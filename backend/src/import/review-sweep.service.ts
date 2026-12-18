import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { mapTmdbSeries } from './import.mapper';
import { ImdbDatasetsService } from './imdb-datasets.service';
import { ImportService } from './import.service';
import type {
  ReviewSweepOptions,
  ReviewSweepSummary,
  SeriesImportData,
} from './import.types';
import {
  applyTwoOfThree,
  ImportVerificationService,
} from './import.verification.service';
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
import { isTmdbStopError, TmdbClient } from './tmdb.client';

const REVIEW_FILE = join(process.cwd(), 'data', 'import-review.md');
const BATCH_SIZE = 3;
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
 * field agrees (status finished on both sides, counts equal), and the
 * two-of-three rule adds the IMDb vote (local dataset end year) on top.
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

/**
 * Second sweep class: TVmaze has no record for the show at all — the
 * match line says "not found" and the whole TVmaze side is n/a (mostly
 * very old shows TVmaze does not cover). These are gated by TMDB finished
 * + IMDb past end year via the two-of-three rule, with the live assess()
 * retry first (TVmaze may find them now). A lookup-error line (e.g.
 * "TVmaze match: TVmaze request failed") is NOT this class — that is a
 * transient failure, not a missing record.
 */
export function isReviewSweepNoMatchCandidate(raw: string): boolean {
  const matchLine = /TVmaze match: (.*)/.exec(raw)?.[1]?.trim() ?? '';

  if (matchLine !== 'not found') {
    return false;
  }

  const status = /- Status: TMDB `([^`]*)` \/ TVmaze `([^`]*)`/.exec(raw);

  if (!status) {
    return false;
  }

  return FINISHED_STATUSES.has(status[1].trim().toLowerCase());
}

/**
 * Third sweep class: entries written when the TVmaze lookup itself failed
 * (403/429/network — the match line carries the error instead of a show or
 * "not found"). New transient failures no longer create review entries
 * (they go to the import checkpoint), but entries already stranded in the
 * file this way deserve a live re-check too.
 */
export function isReviewSweepTransientCandidate(raw: string): boolean {
  const matchLine = /TVmaze match: (.*)/.exec(raw)?.[1]?.trim() ?? '';

  return /request failed|\b403\b|\b429\b/i.test(matchLine);
}

interface FetchedCandidate {
  entry: ParsedReviewEntry;
  data: SeriesImportData | null;
  failed: boolean;
}

@Injectable()
export class ReviewSweepService {
  private readonly logger = new Logger(ReviewSweepService.name);

  constructor(
    private readonly tmdbClient: TmdbClient,
    private readonly verificationService: ImportVerificationService,
    private readonly importService: ImportService,
    private readonly imdbDatasets: ImdbDatasetsService,
  ) {}

  /**
   * Targeted sweep of backend/data/import-review.md, in two classes:
   * status-only candidates (both sides finished, counts agree) and
   * TVmaze-not-found candidates (no TVmaze record at all, TMDB finished).
   * Each candidate is re-checked live — assess() first (TVmaze may find
   * it now), then the two-of-three rule with the IMDb end year from the
   * local dataset (one stream for all candidates). Confirmed candidates
   * are imported; the rest stay in the file.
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

    const statusOnly = entries.filter((entry) =>
      isReviewSweepCandidate(entry.raw),
    );
    const noMatch = entries.filter(
      (entry) =>
        !isReviewSweepCandidate(entry.raw) &&
        isReviewSweepNoMatchCandidate(entry.raw),
    );
    const transient = entries.filter(
      (entry) =>
        !isReviewSweepCandidate(entry.raw) &&
        !isReviewSweepNoMatchCandidate(entry.raw) &&
        isReviewSweepTransientCandidate(entry.raw),
    );
    const candidates = [...statusOnly, ...noMatch, ...transient];

    printLine(
      `${entries.length} entries in the review list — ` +
        `${statusOnly.length} status-only, ${noMatch.length} ` +
        `TVmaze-not-found and ${transient.length} lookup-error ` +
        `candidates to re-check`,
    );

    const summary: ReviewSweepSummary = {
      total: entries.length,
      candidates: candidates.length,
      statusOnlyCandidates: statusOnly.length,
      noMatchCandidates: noMatch.length,
      transientCandidates: transient.length,
      checked: 0,
      imported: 0,
      failed: 0,
      importedSeries: [],
      wouldImport: [],
      stillInReview: entries.length,
    };

    const importedIds = new Set<number>();

    // Phase 1: fetch TMDB details for every candidate and collect their
    // IMDb ids. `checked` counts every candidate that entered the
    // pipeline, including fetch/mapping failures (also counted in
    // `failed`), matching the previous single-phase behavior.
    const fetched: FetchedCandidate[] = [];
    const imdbIds = new Set<string>();

    if (candidates.length > 0) {
      printLine(dim('Fetching details for each candidate…'));
    }

    let stopped = false;

    for (let offset = 0; offset < candidates.length; offset += BATCH_SIZE) {
      const batch = candidates.slice(offset, offset + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(async (candidate): Promise<FetchedCandidate> => {
          const details = await this.tmdbClient.fetchSeriesDetailsWithCredits(
            candidate.tmdbId,
          );
          const mapped = mapTmdbSeries(details);

          if (!mapped.ok) {
            return {
              entry: candidate,
              data: null,
              failed: true,
            };
          }

          return {
            entry: candidate,
            data: mapped.data,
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

          if (isTmdbStopError(result.reason)) {
            // Entries stay in the review file, so nothing is lost; stop
            // fetching instead of hammering TMDB with later batches.
            stopped = true;
          }

          continue;
        }

        const item = result.value;

        printProgress(summary.checked, candidates.length, item.entry.title);

        if (item.failed || !item.data) {
          summary.failed += 1;
          this.logger.warn(
            `Skipping TMDB series ${item.entry.tmdbId}: ` +
              'could not be mapped',
          );
          fetched.push(item);
          continue;
        }

        const imdbId = item.data.externalIds?.imdbId;

        if (imdbId) {
          imdbIds.add(imdbId);
        }

        fetched.push(item);
      }

      if (stopped) {
        printLine(
          'Stopped: TMDB refused further requests (403/429). ' +
            'Unresolved entries stay in the review list for the next sweep.',
        );
        break;
      }

      if (offset + BATCH_SIZE < candidates.length) {
        await delay(BATCH_DELAY_MS);
      }
    }

    // Phase 2: one IMDb dataset stream for all candidates. The dataset is
    // a local file — it is never downloaded from a sweep run.
    const endYears = await this.loadImdbEndYears(imdbIds);

    // Phase 3: live assess() + the two-of-three rule per candidate.
    const assessable = fetched.filter((item) => !item.failed && item.data);
    let assessed = 0;

    if (assessable.length > 0) {
      printLine(dim('Re-checking each candidate live against TVmaze…'));
    }

    for (const item of assessable) {
      const data = item.data as SeriesImportData;
      const { assessment, lookupError } =
        await this.verificationService.assess(data);
      assessed += 1;
      printProgress(assessed, assessable.length, item.entry.title);

      const imdbId = data.externalIds?.imdbId ?? null;
      const finalAssessment = applyTwoOfThree(assessment, {
        tmdbStatus: data.status,
        imdbEndYear: imdbId ? (endYears.get(imdbId) ?? null) : null,
      });

      if (finalAssessment.endedVerdict !== 'confirmed-finished') {
        if (lookupError) {
          // Still failing transiently: entry stays for the next sweep.
          summary.failed += 1;
          this.logger.warn(
            `TVmaze lookup still failing for TMDB ${item.entry.tmdbId}: ` +
              lookupError,
          );
        }

        continue;
      }

      if (dryRun) {
        (summary.wouldImport ??= []).push({
          tmdbId: item.entry.tmdbId,
          name: item.entry.title,
        });
        continue;
      }

      const imported = await this.importService.importVerified(data);

      if (imported.imported) {
        summary.imported += 1;
        (summary.importedSeries ??= []).push({
          tmdbId: item.entry.tmdbId,
          name: item.entry.title,
        });
        importedIds.add(item.entry.tmdbId);
        printLine(green(`✓ Imported: ${item.entry.title}`));
      } else {
        summary.failed += 1;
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

  /**
   * Batch-loads IMDb end years for a whole sweep with ONE dataset stream
   * — never per series. Returns an empty map when there is nothing to
   * look up, when the dataset file is not cached (it is never downloaded
   * from a sweep run), or when the stream fails.
   */
  private async loadImdbEndYears(
    imdbIds: Set<string>,
  ): Promise<Map<string, number | null>> {
    if (imdbIds.size === 0) {
      return new Map();
    }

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
        `IMDb dataset unavailable: ${getErrorMessage(error)} — continuing without the IMDb vote`,
      );
      return new Map();
    }
  }

  private async readReviewFile(filePath: string): Promise<string> {
    try {
      return await readFile(filePath, 'utf8');
    } catch {
      return '';
    }
  }
}
