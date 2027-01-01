import { Logger } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import type { PrismaService } from '../database/prisma.service';
import { mapOriginCountry, mapOriginalLanguage } from './import.mapper';
import type { TmdbClient } from './tmdb.client';
import type { TmdbTvDetails } from './tmdb.types';

const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 500;
/**
 * Bounded + resumable, shared by the language and country backfills:
 * one run fills at most `limit` series (default 300, max 1000).
 * Rows TMDB has no value for (skipped) or that fail do NOT block the
 * run: scanning continues past them within the same run, capped at
 * 3x `limit` attempts so a long stretch of blanks still ends the
 * run. Filled rows drop out of the missing filter, so re-running
 * continues where the last run stopped. If a run updates 0 while
 * `remaining` is still > 0, every attempted row was blank/failed —
 * pass `--after=<nextAfterId>` to scan past them.
 */
export const ORIGIN_BACKFILL_DEFAULT_LIMIT = 300;
export const ORIGIN_BACKFILL_MAX_LIMIT = 1000;
const MAX_ATTEMPTS_PER_UPDATE = 3;

export function clampOriginBackfillLimit(limit?: number): number {
  if (!limit || !Number.isFinite(limit) || limit <= 0) {
    return ORIGIN_BACKFILL_DEFAULT_LIMIT;
  }
  return Math.min(Math.floor(limit), ORIGIN_BACKFILL_MAX_LIMIT);
}

export interface OriginBackfillSummary {
  processed: number;
  updated: number;
  skipped: number;
  failed: number;
  /** Series still missing this field after the run. */
  remaining: number;
  /** Highest series id attempted; feed back as --after to skip blanks. */
  nextAfterId: number | null;
}

type OriginField = 'originalLanguage' | 'originCountry';

function missingWhere(field: OriginField): Prisma.SeriesWhereInput {
  // '' counts as missing too: older writes could store a blank
  // string, which the detail page renders as Unknown exactly like
  // null but a null-only filter would never repair.
  return { OR: [{ [field]: null }, { [field]: '' }] };
}

function extractValue(
  field: OriginField,
  details: TmdbTvDetails,
): string | null {
  return field === 'originalLanguage'
    ? mapOriginalLanguage(details.original_language)
    : mapOriginCountry(details.origin_country);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function runOriginBackfill(options: {
  prisma: PrismaService;
  tmdbClient: TmdbClient;
  field: OriginField;
  label: string;
  limit?: number;
  afterId?: number;
}): Promise<OriginBackfillSummary> {
  const { prisma, tmdbClient, field, label } = options;
  const logger = new Logger(`${label}BackfillService`);
  const updateLimit = clampOriginBackfillLimit(options.limit);
  const attemptLimit = updateLimit * MAX_ATTEMPTS_PER_UPDATE;
  const missing = missingWhere(field);
  const attemptedIds: number[] = [];

  const summary: OriginBackfillSummary = {
    processed: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    remaining: 0,
    nextAfterId: null,
  };

  while (summary.updated < updateLimit && summary.processed < attemptLimit) {
    const take = Math.min(
      updateLimit - summary.updated,
      attemptLimit - summary.processed,
    );
    const series = await prisma.series.findMany({
      where: {
        AND: [
          missing,
          ...(options.afterId ? [{ id: { gt: options.afterId } }] : []),
          ...(attemptedIds.length > 0
            ? [{ id: { notIn: [...attemptedIds] } }]
            : []),
        ],
      },
      select: { id: true, tmdbId: true },
      orderBy: { id: 'asc' },
      take,
    });

    if (series.length === 0) {
      break;
    }

    for (let offset = 0; offset < series.length; offset += BATCH_SIZE) {
      const batch = series.slice(offset, offset + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(async (item) => {
          const details = await tmdbClient.fetchSeriesDetails(item.tmdbId);
          const value = extractValue(field, details);

          if (!value) {
            return 'skipped' as const;
          }

          // updateMany with the missing filter: a concurrent import
          // that already filled the field is never overwritten.
          const result = await prisma.series.updateMany({
            where: { id: item.id, ...missing },
            data: { [field]: value },
          });

          return result.count > 0 ? ('updated' as const) : ('skipped' as const);
        }),
      );

      for (const [index, result] of results.entries()) {
        const item = batch[index] as (typeof batch)[number];
        attemptedIds.push(item.id);
        summary.nextAfterId = Math.max(summary.nextAfterId ?? 0, item.id);
        summary.processed += 1;

        if (result.status === 'rejected') {
          summary.failed += 1;
        } else if (result.value === 'updated') {
          summary.updated += 1;
        } else {
          summary.skipped += 1;
        }
      }

      if (offset + BATCH_SIZE < series.length) {
        await delay(BATCH_DELAY_MS);
      }
    }
  }

  summary.remaining = await prisma.series.count({ where: missing });
  logger.log(`${label} backfill complete: ${JSON.stringify(summary)}`);

  return summary;
}
