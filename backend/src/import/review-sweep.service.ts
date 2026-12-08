import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { mapTmdbSeries } from './import.mapper';
import { ImportService } from './import.service';
import type {
  ReviewSweepOptions,
  ReviewSweepSummary,
  SeriesImportData,
} from './import.types';
import { ImportVerificationService } from './import.verification.service';
import { parseReviewEntries, rewriteReviewFile } from './review.writer';
import type { ParsedReviewEntry } from './review.writer';
import {
  dim,
  finishProgress,
  formatReviewSweepHeader,
  green,
  printLine,
  printProgress,
} from './terminal-output';
import { TmdbClient } from './tmdb.client';

const REVIEW_FILE = join(process.cwd(), 'data', 'import-review.md');
const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 150;

const FINISHED_STATUSES = new Set(['ended', 'canceled', 'cancelled']);

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * A review entry is a sweep candidate when the ONLY disagreement is the
 * status wording: both sides say the show finished (case-insensitive;
 * Ended/Canceled/Cancelled are one family) and seasons, episodes and
 * first air year all agree. OMDb is ignored — it is only a tiebreaker.
 * Any missing or unparseable line disqualifies the entry (skip safely).
 *
 * This reads file text only; it never decides an import. The live
 * check in runReviewSweep is the import gate: assess() confirms a
 * candidate on an exact-ID match, or on a title-only match when every
 * field agrees (status finished on both sides, counts equal).
 */
export function isReviewSweepCandidate(raw: string): boolean {
  const status = /- Status: TMDB `([^`]*)` \/ TVmaze `([^`]*)`/.exec(raw);
  const seasons = /- Seasons: TMDB `([^`]*)` \/ TVmaze `([^`]*)`/.exec(raw);
  const episodes = /- Episodes: TMDB `([^`]*)` \/ TVmaze `([^`]*)`/.exec(raw);
  const year = /- First air year: TMDB `([^`]*)` \/ TVmaze `([^`]*)`/.exec(raw);

  if (!status || !seasons || !episodes || !year) {
    return false;
  }

  const tmdbStatus = status[1].trim().toLowerCase();
  const tvmazeStatus = status[2].trim().toLowerCase();

  return (
    FINISHED_STATUSES.has(tmdbStatus) &&
    FINISHED_STATUSES.has(tvmazeStatus) &&
    seasons[1].trim() === seasons[2].trim() &&
    episodes[1].trim() === episodes[2].trim() &&
    year[1].trim() === year[2].trim()
  );
}

interface CheckedCandidate {
  entry: ParsedReviewEntry;
  data: SeriesImportData | null;
  confirmed: boolean;
  failed: boolean;
}

@Injectable()
export class ReviewSweepService {
  private readonly logger = new Logger(ReviewSweepService.name);

  constructor(
    private readonly tmdbClient: TmdbClient,
    private readonly verificationService: ImportVerificationService,
    private readonly importService: ImportService,
  ) {}

  /**
   * Targeted sweep of backend/data/import-review.md: re-checks only the
   * status-only candidates (both sides finished, counts agree) against
   * live TVmaze and imports the ones the live check confirms — an
   * exact-ID match, or a title-only match with every field agreeing.
   *
   * The live check is check-only: assess() never writes review entries,
   * so a failed candidate is simply left in the file (never duplicated).
   * The file is rewritten with only unresolved entries, and only on a
   * real run where at least one series was imported.
   *
   * Dry-run runs the live checks (network reads only) but imports
   * nothing and never rewrites the file.
   */
  async runReviewSweep(
    options: ReviewSweepOptions = {},
    filePath: string = REVIEW_FILE,
  ): Promise<ReviewSweepSummary> {
    const dryRun = options.dryRun ?? false;
    const entries = parseReviewEntries(await this.readReviewFile(filePath));

    printLine(formatReviewSweepHeader({ total: entries.length, dryRun }));

    const candidates = entries.filter((entry) =>
      isReviewSweepCandidate(entry.raw),
    );

    printLine(
      `${entries.length} entries in the review list — ` +
        `${candidates.length} status-only candidates to re-check`,
    );

    const summary: ReviewSweepSummary = {
      total: entries.length,
      candidates: candidates.length,
      checked: 0,
      imported: 0,
      failed: 0,
      importedSeries: [],
      wouldImport: [],
      stillInReview: entries.length,
    };

    const importedIds = new Set<number>();

    if (candidates.length > 0) {
      printLine(dim('Re-checking each candidate live against TVmaze…'));
    }

    for (let offset = 0; offset < candidates.length; offset += BATCH_SIZE) {
      const batch = candidates.slice(offset, offset + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(async (candidate): Promise<CheckedCandidate> => {
          const details = await this.tmdbClient.fetchSeriesDetailsWithCredits(
            candidate.tmdbId,
          );
          const mapped = mapTmdbSeries(details);

          if (!mapped.ok) {
            return {
              entry: candidate,
              data: null,
              confirmed: false,
              failed: true,
            };
          }

          const { assessment } = await this.verificationService.assess(
            mapped.data,
          );

          return {
            entry: candidate,
            data: mapped.data,
            confirmed: assessment.endedVerdict === 'confirmed-finished',
            failed: false,
          };
        }),
      );

      for (const result of results) {
        summary.checked += 1;

        if (result.status === 'rejected') {
          summary.failed += 1;
          this.logger.warn(
            `Sweep check failed: ${getErrorMessage(result.reason)}`,
          );
          continue;
        }

        const checked = result.value;

        printProgress(summary.checked, candidates.length, checked.entry.title);

        if (checked.failed) {
          summary.failed += 1;
          this.logger.warn(
            `Skipping TMDB series ${checked.entry.tmdbId}: ` +
              'could not be mapped',
          );
          continue;
        }

        if (!checked.confirmed || !checked.data) {
          continue;
        }

        if (dryRun) {
          (summary.wouldImport ??= []).push({
            tmdbId: checked.entry.tmdbId,
            name: checked.entry.title,
          });
          continue;
        }

        const imported = await this.importService.importVerified(checked.data);

        if (imported.imported) {
          summary.imported += 1;
          (summary.importedSeries ??= []).push({
            tmdbId: checked.entry.tmdbId,
            name: checked.entry.title,
          });
          importedIds.add(checked.entry.tmdbId);
          printLine(green(`✓ Imported: ${checked.entry.title}`));
        } else {
          summary.failed += 1;
        }
      }

      if (offset + BATCH_SIZE < candidates.length) {
        await delay(BATCH_DELAY_MS);
      }
    }

    finishProgress();

    const unresolved = entries
      .filter((entry) => !importedIds.has(entry.tmdbId))
      .map((entry) => entry.raw);

    if (!dryRun && summary.imported > 0) {
      await rewriteReviewFile(filePath, unresolved);
    }

    summary.stillInReview = dryRun
      ? entries.length - (summary.wouldImport?.length ?? 0)
      : unresolved.length;

    return summary;
  }

  private async readReviewFile(filePath: string): Promise<string> {
    try {
      return await readFile(filePath, 'utf8');
    } catch {
      return '';
    }
  }
}
