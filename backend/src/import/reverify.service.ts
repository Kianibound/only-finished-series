import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { mapTmdbStatus, mapTmdbSeries } from './import.mapper';
import { ImportService } from './import.service';
import {
  applyTwoOfThree,
  ImportVerificationService,
} from './import.verification.service';
import type { SeriesImportData } from './import.types';
import { ImdbDatasetsService } from './imdb-datasets.service';
import { OmdbClient } from './omdb.client';
import { parseReviewEntries, rewriteReviewFile } from './review.writer';
import type { ParsedReviewEntry } from './review.writer';
import { TmdbClient } from './tmdb.client';
import type { VerificationAssessment } from './verification.types';

const REVIEW_FILE = join(process.cwd(), 'data', 'import-review.md');
const DATA_DIR = join(process.cwd(), 'data');
const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 150;
const RECHECK_MONTHS = 3;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function recheckDate(now: Date): string {
  const date = new Date(now);
  date.setMonth(date.getMonth() + RECHECK_MONTHS);
  return date.toISOString().slice(0, 10);
}

function withRecheckAfter(raw: string, date: string): string {
  if (raw.includes('- Recheck after:')) {
    return raw;
  }

  const marker = raw.match(/<!-- tmdb:\d+ -->/);

  if (!marker) {
    return raw;
  }

  return raw.replace(marker[0], `- Recheck after: ${date}\n${marker[0]}`);
}

function parseYear(value: string | null | undefined): number | null {
  if (!value) {
    return null;
  }

  const year = Number(value.slice(0, 4));
  return Number.isInteger(year) && year > 0 ? year : null;
}

export interface ReviewDistribution {
  total: number;
  lookupError: number;
  statusOnly: number;
  countsYearOnly: number;
  statusAndCounts: number;
  clean: number;
}

export interface VerdictRow {
  tmdbId: number;
  title: string;
  matchType: string;
  tvmazeStatus: string | null;
  imdbEndYear: number | null;
  endedVerdict: string;
  action: 'import' | 'keep' | 'report';
  warnings: string[];
  sources: string[];
}

export interface ImportedRecord {
  tmdbId: number;
  title: string;
  sources: string[];
  warnings: string[];
}

export interface ReverifySummary {
  total: number;
  importable: number;
  imported: ImportedRecord[];
  kept: VerdictRow[];
  failed: number;
  matchTypes: Record<string, number>;
  keptByReason: Record<string, number>;
}

interface AssessedEntry {
  entry: ParsedReviewEntry;
  data: SeriesImportData;
  assessment: VerificationAssessment;
  imdbId: string | null;
}

function classifyText(text: string): ReviewDistribution {
  const entries = parseReviewEntries(text);
  const distribution: ReviewDistribution = {
    total: entries.length,
    lookupError: 0,
    statusOnly: 0,
    countsYearOnly: 0,
    statusAndCounts: 0,
    clean: 0,
  };

  for (const entry of entries) {
    const status = /- Status: TMDB `([^`]*)` \/ TVmaze `([^`]*)`/.exec(
      entry.raw,
    );
    const seasons = /- Seasons: TMDB `([^`]*)` \/ TVmaze `([^`]*)`/.exec(
      entry.raw,
    );
    const episodes = /- Episodes: TMDB `([^`]*)` \/ TVmaze `([^`]*)`/.exec(
      entry.raw,
    );
    const year = /- First air year: TMDB `([^`]*)` \/ TVmaze `([^`]*)`/.exec(
      entry.raw,
    );
    const matchLine = /TVmaze match: (.*)/.exec(entry.raw)?.[1] ?? '';
    const hasMatch = /\(TVmaze \d+\)/.test(matchLine);
    const countsDiff = Boolean(
      (seasons && seasons[1] !== seasons[2]) ||
      (episodes && episodes[1] !== episodes[2]) ||
      (year && year[1] !== year[2]),
    );
    const statusDiff = Boolean(
      status && status[1] !== status[2] && status[2] !== 'n/a',
    );

    if (!hasMatch) {
      distribution.lookupError += 1;
    } else if (statusDiff && countsDiff) {
      distribution.statusAndCounts += 1;
    } else if (statusDiff) {
      distribution.statusOnly += 1;
    } else if (countsDiff) {
      distribution.countsYearOnly += 1;
    } else {
      distribution.clean += 1;
    }
  }

  return distribution;
}

@Injectable()
export class ReverifyService {
  private readonly logger = new Logger(ReverifyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tmdbClient: TmdbClient,
    private readonly verificationService: ImportVerificationService,
    private readonly importService: ImportService,
    private readonly imdbDatasets: ImdbDatasetsService,
    private readonly omdbClient: OmdbClient,
  ) {}

  async classify(): Promise<ReviewDistribution> {
    return classifyText(await this.readReviewFile());
  }

  async runReview(dryRun: boolean): Promise<ReverifySummary> {
    const entries = parseReviewEntries(await this.readReviewFile());
    this.logger.log(
      `Re-verifying ${entries.length} review entries${
        dryRun ? ' (dry run, nothing will be imported)' : ''
      }`,
    );

    const assessed: AssessedEntry[] = [];
    let failed = 0;

    for (let offset = 0; offset < entries.length; offset += BATCH_SIZE) {
      const batch = entries.slice(offset, offset + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(async (entry) => {
          const details = await this.tmdbClient.fetchSeriesDetailsWithCredits(
            entry.tmdbId,
          );
          const mapped = mapTmdbSeries(details);

          if (!mapped.ok) {
            return null;
          }

          const { assessment } = await this.verificationService.assess(
            mapped.data,
          );

          return {
            entry,
            data: mapped.data,
            assessment,
            imdbId: mapped.data.externalIds?.imdbId ?? null,
          };
        }),
      );

      for (const result of results) {
        if (result.status === 'fulfilled' && result.value) {
          assessed.push(result.value);
        } else {
          failed += 1;
        }
      }

      if (offset + BATCH_SIZE < entries.length) {
        await delay(BATCH_DELAY_MS);
      }
    }

    const endYears = await this.loadImdbEndYears(
      assessed.map((item) => ({
        assessment: item.assessment,
        imdbId: item.imdbId,
      })),
    );

    const evaluated = assessed.map((item) => ({
      ...item,
      row: this.buildRow(
        item.entry.tmdbId,
        item.entry.title,
        item.assessment,
        item.imdbId,
        endYears,
        item.data.status,
      ),
    }));

    if (dryRun) {
      for (const item of evaluated) {
        this.logger.log(this.formatRow(item.row));
      }
      this.logger.log(
        `Dry run summary: total=${evaluated.length} would-import=${evaluated.filter((item) => item.row.action === 'import').length} keep=${evaluated.filter((item) => item.row.action === 'keep').length} failed=${failed}`,
      );
      this.logger.log(
        `Match types: ${JSON.stringify(
          this.countBy(
            evaluated.map((item) => item.row),
            (row) => row.matchType,
          ),
        )}`,
      );
      this.logger.log(
        `Keep reasons: ${JSON.stringify(
          this.countBy(
            evaluated
              .filter((item) => item.row.action === 'keep')
              .map((item) => item.row),
            (row) =>
              row.tvmazeStatus ? `tvmaze-${row.tvmazeStatus}` : 'no-match',
          ),
        )}`,
      );

      return {
        total: evaluated.length,
        importable: evaluated.filter((item) => item.row.action === 'import')
          .length,
        imported: [],
        kept: evaluated
          .filter((item) => item.row.action === 'keep')
          .map((item) => item.row),
        failed,
        matchTypes: this.countBy(
          evaluated.map((item) => item.row),
          (row) => row.matchType,
        ),
        keptByReason: this.countBy(
          evaluated
            .filter((item) => item.row.action === 'keep')
            .map((item) => item.row),
          (row) =>
            row.tvmazeStatus ? `tvmaze-${row.tvmazeStatus}` : 'no-match',
        ),
      };
    }

    const imported: ImportedRecord[] = [];

    for (const item of evaluated) {
      if (item.row.action !== 'import') {
        continue;
      }

      const result = await this.importService.importVerified(item.data);

      if (result.imported) {
        imported.push({
          tmdbId: item.row.tmdbId,
          title: item.row.title,
          sources: item.row.sources,
          warnings: item.row.warnings,
        });
        this.logger.log(
          `Imported TMDB ${item.row.tmdbId} (${item.row.title}) — agreed: ${item.row.sources.join(
            ' + ',
          )}`,
        );
      } else {
        failed += 1;
      }
    }

    const unresolved = evaluated
      .filter((item) => item.row.action === 'keep')
      .map((item) => withRecheckAfter(item.entry.raw, recheckDate(new Date())));

    await rewriteReviewFile(REVIEW_FILE, unresolved);
    await this.writeLog(
      evaluated.map((item) => item.row),
      imported,
    );

    const summary: ReverifySummary = {
      total: evaluated.length,
      importable: evaluated.filter((item) => item.row.action === 'import')
        .length,
      imported,
      kept: evaluated
        .filter((item) => item.row.action === 'keep')
        .map((item) => item.row),
      failed,
      matchTypes: this.countBy(
        evaluated.map((item) => item.row),
        (row) => row.matchType,
      ),
      keptByReason: this.countBy(
        evaluated
          .filter((item) => item.row.action === 'keep')
          .map((item) => item.row),
        (row) => (row.tvmazeStatus ? `tvmaze-${row.tvmazeStatus}` : 'no-match'),
      ),
    };

    this.logger.log(
      `Re-verify summary: total=${summary.total} imported=${summary.imported.length} kept=${summary.kept.length} failed=${summary.failed}`,
    );
    this.logger.log(`Match types: ${JSON.stringify(summary.matchTypes)}`);
    this.logger.log(`Kept by reason: ${JSON.stringify(summary.keptByReason)}`);

    return summary;
  }

  async runInDb(): Promise<VerdictRow[]> {
    const rows = await this.prisma.series.findMany({
      select: {
        tmdbId: true,
        title: true,
        seasonCount: true,
        episodeCount: true,
        firstAirYear: true,
      },
      orderBy: { tmdbId: 'asc' },
    });

    this.logger.log(
      `Re-checking ${rows.length} in-database series (report only, no deletes)`,
    );

    const assessed: Array<{
      tmdbId: number;
      title: string;
      assessment: VerificationAssessment;
      imdbId: string | null;
      tmdbStatus: string | null;
    }> = [];

    for (let offset = 0; offset < rows.length; offset += BATCH_SIZE) {
      const batch = rows.slice(offset, offset + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(async (row) => {
          const details = await this.tmdbClient.fetchSeriesDetails(row.tmdbId);
          const imdbId = details.external_ids?.imdb_id?.trim() || null;
          const tvdbId =
            details.external_ids?.tvdb_id !== undefined &&
            details.external_ids?.tvdb_id !== null
              ? String(details.external_ids.tvdb_id)
              : null;
          const tmdbStatus = mapTmdbStatus(details.status) ?? details.status;
          const { assessment } = await this.verificationService.assess({
            tmdbId: row.tmdbId,
            title: details.name,
            status: tmdbStatus,
            seasonCount: details.number_of_seasons ?? row.seasonCount,
            episodeCount: details.number_of_episodes ?? row.episodeCount,
            firstAirYear: parseYear(details.first_air_date),
            externalIds: { imdbId, tvdbId },
          });

          return {
            tmdbId: row.tmdbId,
            title: details.name,
            assessment,
            imdbId,
            tmdbStatus,
          };
        }),
      );

      for (const result of results) {
        if (result.status === 'fulfilled') {
          assessed.push(result.value);
        }
      }

      if (offset + BATCH_SIZE < rows.length) {
        await delay(BATCH_DELAY_MS);
      }
    }

    const endYears = await this.loadImdbEndYears(
      assessed.map((item) => ({
        assessment: item.assessment,
        imdbId: item.imdbId,
      })),
    );

    const report: VerdictRow[] = [];

    for (const item of assessed) {
      const row = this.buildRow(
        item.tmdbId,
        item.title,
        item.assessment,
        item.imdbId,
        endYears,
        item.tmdbStatus,
      );

      if (row.endedVerdict !== 'confirmed-finished') {
        report.push({ ...row, action: 'report' });
        this.logger.warn(
          `REPORT ONLY | ${item.tmdbId} | ${item.title} | ${row.endedVerdict} | TVmaze ${row.tvmazeStatus ?? 'n/a'} | ${row.matchType}`,
        );
      }
    }

    this.logger.log(
      `In-DB report: ${report.length} of ${assessed.length} series are not confirmed finished (no deletes performed)`,
    );

    return report;
  }

  private async loadImdbEndYears(
    entries: Array<{
      assessment: VerificationAssessment;
      imdbId: string | null;
    }>,
  ): Promise<Map<string, number | null>> {
    const imdbIds = new Set<string>();

    // The combiner can rescue any verdict that is not already confirmed
    // ('running' via TVmaze + IMDb, or 'unknown' via TMDB + IMDb), so
    // collect ids for all of them — not only the 'running' ones.
    for (const item of entries) {
      if (
        item.assessment.endedVerdict !== 'confirmed-finished' &&
        item.imdbId
      ) {
        imdbIds.add(item.imdbId);
      }
    }

    if (imdbIds.size === 0) {
      return new Map();
    }

    // Never download the dataset from a re-verify run: when it is not
    // cached, the IMDb vote is simply unavailable and the TVmaze-only
    // rule applies (no OMDb fallback either).
    if (!(await this.imdbDatasets.hasCachedDataset())) {
      this.logger.warn(
        'IMDb dataset not cached — continuing without the IMDb vote',
      );
      return new Map();
    }

    try {
      return await this.imdbDatasets.loadEndYears(imdbIds);
    } catch (error) {
      this.logger.warn(
        `IMDb dataset unavailable: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    const fallback = new Map<string, number | null>();

    if (!this.omdbClient.isConfigured) {
      return fallback;
    }

    for (const imdbId of imdbIds) {
      const lookup = await this.omdbClient.lookupByImdbId(imdbId);

      if (lookup.found && lookup.endYear !== null) {
        fallback.set(imdbId, lookup.endYear);
      }
    }

    return fallback;
  }

  private buildRow(
    tmdbId: number,
    title: string,
    assessment: VerificationAssessment,
    imdbId: string | null,
    endYears: Map<string, number | null>,
    tmdbStatus: string | null,
  ): VerdictRow {
    const imdbEndYear = imdbId ? (endYears.get(imdbId) ?? null) : null;
    const finalAssessment = applyTwoOfThree(assessment, {
      tmdbStatus,
      imdbEndYear,
    });
    const confirmed = finalAssessment.endedVerdict === 'confirmed-finished';

    return {
      tmdbId,
      title,
      matchType: finalAssessment.matchType,
      tvmazeStatus: finalAssessment.tvmaze?.status ?? null,
      imdbEndYear,
      endedVerdict: finalAssessment.endedVerdict,
      action: confirmed ? 'import' : 'keep',
      warnings: finalAssessment.warnings.map((warning) => warning.field),
      sources: finalAssessment.sources,
    };
  }

  private formatRow(row: VerdictRow): string {
    return `${row.action.toUpperCase().padEnd(6)} | ${row.tmdbId} | ${
      row.title
    } | ${row.matchType} | TVmaze ${row.tvmazeStatus ?? 'n/a'} | IMDb end ${
      row.imdbEndYear ?? 'n/a'
    } | warnings: ${row.warnings.join(',') || 'none'}`;
  }

  private async writeLog(
    rows: VerdictRow[],
    imported: ImportedRecord[],
  ): Promise<void> {
    const lines = [
      `# Re-verify decision log (${new Date().toISOString()})`,
      '',
      `Imported: ${imported.length}`,
      ...imported.map(
        (item) =>
          `- IMPORT ${item.tmdbId} — ${item.title} — agreed: ${item.sources.join(
            ' + ',
          )} — warnings: ${item.warnings.join(', ') || 'none'}`,
      ),
      '',
      `Kept: ${rows.filter((row) => row.action === 'keep').length}`,
      ...rows
        .filter((row) => row.action === 'keep')
        .map(
          (row) =>
            `- KEEP ${row.tmdbId} — ${row.title} — ${row.endedVerdict} — match ${
              row.matchType
            } — TVmaze ${row.tvmazeStatus ?? 'n/a'}`,
        ),
      '',
    ];

    const fileName = `reverify-log-${new Date().toISOString().slice(0, 10)}.md`;
    await writeFile(join(DATA_DIR, fileName), lines.join('\n'), 'utf8');
  }

  private countBy(
    rows: VerdictRow[],
    keyOf: (row: VerdictRow) => string,
  ): Record<string, number> {
    const counts: Record<string, number> = {};

    for (const row of rows) {
      const key = keyOf(row);
      counts[key] = (counts[key] ?? 0) + 1;
    }

    return counts;
  }

  private async readReviewFile(): Promise<string> {
    try {
      return await readFile(REVIEW_FILE, 'utf8');
    } catch {
      return '';
    }
  }
}
