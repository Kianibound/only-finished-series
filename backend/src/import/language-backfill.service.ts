import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { TmdbClient } from './tmdb.client';

const BATCH_SIZE = 5;
/**
 * Bounded + resumable: one run fills at most DEFAULT_LIMIT series
 * (oldest first); rows already filled are excluded by the null
 * filter, so re-running simply continues where the last run
 * stopped. The summary reports how many are still missing.
 */
export const ORIGIN_BACKFILL_DEFAULT_LIMIT = 300;
export const ORIGIN_BACKFILL_MAX_LIMIT = 1000;

export function clampOriginBackfillLimit(limit?: number): number {
  if (!limit || !Number.isFinite(limit) || limit <= 0) {
    return ORIGIN_BACKFILL_DEFAULT_LIMIT;
  }
  return Math.min(Math.floor(limit), ORIGIN_BACKFILL_MAX_LIMIT);
}
const BATCH_DELAY_MS = 500;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

@Injectable()
export class LanguageBackfillService {
  private readonly logger = new Logger(LanguageBackfillService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tmdbClient: TmdbClient,
  ) {}

  async backfill(limit?: number): Promise<{
    processed: number;
    updated: number;
    skipped: number;
    failed: number;
    /** Series still missing this field after the run. */
    remaining: number;
  }> {
    const take = clampOriginBackfillLimit(limit);
    const series = await this.prisma.series.findMany({
      // Every series missing a language (the detail page shows it
      // for all series now, not only animation).
      where: { originalLanguage: null },
      select: { id: true, tmdbId: true },
      orderBy: { id: 'asc' },
      take,
    });

    const summary = {
      processed: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
      remaining: 0,
    };

    for (let offset = 0; offset < series.length; offset += BATCH_SIZE) {
      const batch = series.slice(offset, offset + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(async (item) => {
          const details = await this.tmdbClient.fetchSeriesDetails(item.tmdbId);
          const language = details.original_language?.trim() || null;

          if (!language) {
            return 'skipped' as const;
          }

          await this.prisma.series.update({
            where: { id: item.id },
            data: { originalLanguage: language },
          });

          return 'updated' as const;
        }),
      );

      for (const result of results) {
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

    summary.remaining = await this.prisma.series.count({
      where: { originalLanguage: null },
    });
    this.logger.log(`Language backfill complete: ${JSON.stringify(summary)}`);

    return summary;
  }
}
