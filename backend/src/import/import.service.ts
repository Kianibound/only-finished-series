import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../database/prisma.service';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  clearCheckpointIds,
  MAX_IMPORT_ATTEMPTS,
  readCheckpoint,
  resolveCheckpointPath,
  writeCheckpoint,
} from './import-checkpoint';
import { parseReviewEntries } from './review.writer';
import { CreditsService } from './credits.service';
import {
  clampGoodRatedLimit,
  GOOD_RATED_MIN_VOTE_AVERAGE,
  GOOD_RATED_MIN_VOTE_COUNT,
  selectGoodRatedCandidates,
} from './good-rated-import';
import { mapTmdbSeries } from './import.mapper';
import type {
  GoodRatedOptions,
  GoodRatedSummary,
  ImportDiscoveredOptions,
  ImportGenre,
  ImportPhase,
  ImportProgressCallback,
  ImportProgressSnapshot,
  ImportNetwork,
  ImportProgressEvent,
  ImportSummary,
  SeriesImportData,
  WeeklyCheckOptions,
  WeeklyCheckSummary,
} from './import.types';
import { ImportVerificationService } from './import.verification.service';
import { ImdbDatasetsService } from './imdb-datasets.service';
import {
  applyImdbRatings,
  type ImdbRatingsTarget,
} from './imdb-ratings.writer';
import { computeWorthScore } from '../worth-score/worth-score';
import {
  dim,
  finishProgress,
  formatWeeklyCheckHeader,
  green,
  printLine,
  printProgress,
} from './terminal-output';
import { isTmdbStopError, TmdbClient } from './tmdb.client';
import type {
  TmdbDiscoverItem,
  TmdbSeriesDetailsWithCredits,
} from './tmdb.types';
import type { VerificationIssue } from './verification.types';

const DEFAULT_IMPORT_LIMIT = 200;
const MAX_IMPORT_LIMIT = 2000;
const DEFAULT_RATING_IMPORT_LIMIT = 1000;
const MAX_RATING_IMPORT_LIMIT = 2000;
/**
 * Detail fetches run 3 series at a time (each series = details + credits +
 * videos). The TMDB client's global pacing/concurrency cap is the real
 * limiter; the smaller batch just keeps bursts short.
 */
const DETAIL_BATCH_SIZE = 3;
const BATCH_DELAY_MS = 150;
const DEFAULT_WEEKLY_CHECK_DAYS = 14;
const MAX_WEEKLY_CHECK_DAYS = 365;
const WEEKLY_CHECK_DISCOVER_LIMIT = 1000;
/**
 * Large weekly/backfill windows are discovered in sub-windows of this many
 * days (air_date.gte/lte per chunk), so the 1000-per-status discover cap
 * applies per chunk instead of silently truncating a whole year to its
 * 1000 most popular finales.
 */
const WEEKLY_CHECK_CHUNK_DAYS = 31;
/**
 * Deeper search rotation (2027-01-01 decision). The old Deeper button
 * re-scanned only the last 180 days, so a good series that ended
 * earlier and was never imported stayed missed forever. A single
 * full-history discovery would mean ~75 years x 12 chunks x 2
 * statuses of paced TMDB pages in one run — hours of finding, huge
 * rate-limit pressure, and a pause would restart discovery from
 * scratch. Instead each Deeper run covers ONE 180-day finale window
 * (the same bounded TMDB load as before), then a saved cursor moves
 * the window 180 days older: run 1 = last 6 months, run 2 = the 6
 * months before that, and so on down to DEEPER_SEARCH_FLOOR, where
 * it wraps back to today (known ids are skipped before any detail
 * fetch, so a fresh rotation is cheap). Candidates past the 300/run
 * cap stay checkpointed for Resume exactly as before, and the
 * cursor only advances after discovery for the window completes —
 * pausing or a TMDB stop during finding re-runs the same window.
 * The separate good sweep (7+, any age) still covers old *good*
 * series in one threshold pass; this rotation covers everything
 * else, at any rating, over repeated runs.
 */
export const DEEPER_SEARCH_SLICE_DAYS = 180;
export const DEEPER_SEARCH_FLOOR = '1950-01-01';
const KNOWN_ID_CHUNK_SIZE = 500;
/**
 * Per-series deadlines. Every external request already has its own
 * timeout (TMDB 20s, TVmaze/OMDb 15s, capped Retry-After), but a series
 * is several requests plus retries, so one bad series could still park
 * checking for minutes. Past these deadlines the series is queued in
 * the checkpoint as a transient failure and the run moves on.
 */
export const SERIES_DETAIL_TIMEOUT_MS = 120_000;
export const SERIES_VERIFY_TIMEOUT_MS = 90_000;

/**
 * Cooperative pause signal (admin Import modal). Thrown at safe points
 * — between discover pages, detail batches and individual series — and
 * caught by the pipeline, which checkpoints every unfinished id so
 * Resume continues exactly where the run paused. Never escapes the
 * import service as an error.
 */
export class ImportPauseSignal extends Error {
  constructor() {
    super('Import paused by admin');
    this.name = 'ImportPauseSignal';
  }
}

function throwIfPaused(options: { shouldPause?: () => boolean }): void {
  if (options.shouldPause?.()) {
    throw new ImportPauseSignal();
  }
}

/**
 * Race a promise against a deadline. The abandoned promise keeps its
 * own request timeouts and its rejection is swallowed here so it can
 * never become an unhandled rejection after the run moved on.
 */
function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  promise.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  return Promise.race([promise, deadline]).finally(() => {
    clearTimeout(timer);
  });
}

/** Mutable per-run bookkeeping for checkpointing (see import-checkpoint). */
interface ImportRunState {
  candidateIds: number[];
  /** Ids with a checking disposition (admin-modal `checked` count). */
  checkedIds: Set<number>;
  /** Ids whose detail fetch settled (admin-modal `fetched` count). */
  fetchedIds: Set<number>;
  /** Ids beyond the per-run cap, checkpointed for later runs. */
  deferredIds: number[];
  /** Ids with a final disposition: imported, review-listed, map-skipped. */
  completedIds: Set<number>;
  failedIds: number[];
  retryIds: number[];
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * First day (YYYY-MM-DD, UTC) of the weekly-check window: `sinceDays` days
 * before `now`. Pure for testability; the service passes `new Date()`.
 */
export function weeklyCheckSinceDate(
  sinceDays: number,
  now: Date = new Date(),
): string {
  const since = new Date(now);
  since.setUTCDate(since.getUTCDate() - sinceDays);
  return since.toISOString().slice(0, 10);
}

/**
 * Split the weekly-check window into <=31-day sub-windows, oldest first.
 * Each chunk is discovered separately (air_date.gte/lte), so a 365-day
 * backfill gets the 1000-per-status cap per chunk instead of once for the
 * whole year. Pure for testability.
 */
export function weeklyCheckWindows(
  sinceDays: number,
  now: Date = new Date(),
): Array<{ since: string; until: string }> {
  const until = now.toISOString().slice(0, 10);
  return windowsBetween(weeklyCheckSinceDate(sinceDays, now), until);
}

/**
 * Split an explicit [since, until] finale window into <=31-day
 * sub-windows, oldest first (same per-chunk discover-cap reasoning
 * as weeklyCheckWindows). Pure for testability.
 */
export function windowsBetween(
  since: string,
  until: string,
): Array<{ since: string; until: string }> {
  const windows: Array<{ since: string; until: string }> = [];
  let cursor = new Date(`${until}T00:00:00Z`);
  const floor = new Date(`${since}T00:00:00Z`);

  while (cursor > floor) {
    const chunkStart = new Date(cursor);
    chunkStart.setUTCDate(chunkStart.getUTCDate() - WEEKLY_CHECK_CHUNK_DAYS);
    const start = chunkStart < floor ? floor : chunkStart;
    windows.unshift({
      since: start.toISOString().slice(0, 10),
      until: cursor.toISOString().slice(0, 10),
    });
    cursor = start;
  }

  return windows;
}

export interface DeeperSearchWindow {
  since: string;
  until: string;
  /** Cursor to save once discovery completes; null = wrap to today. */
  nextUntil: string | null;
}

/**
 * The deeper-search window for one run, from the saved cursor
 * (`deeperNextUntil`, null = first run / fresh rotation). Each run
 * covers DEEPER_SEARCH_SLICE_DAYS ending at the cursor; the next
 * cursor is this window's start, or null (wrap to today) once the
 * floor is reached. A cursor in the future or before the floor is
 * treated as a fresh rotation, never a broken window. Pure.
 */
export function deeperSearchWindow(
  cursor: string | null | undefined,
  now: Date = new Date(),
): DeeperSearchWindow {
  const today = now.toISOString().slice(0, 10);
  const until =
    cursor && cursor <= today && cursor > DEEPER_SEARCH_FLOOR ? cursor : today;
  const start = new Date(`${until}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - DEEPER_SEARCH_SLICE_DAYS);
  const since =
    start.toISOString().slice(0, 10) < DEEPER_SEARCH_FLOOR
      ? DEEPER_SEARCH_FLOOR
      : start.toISOString().slice(0, 10);

  return {
    since,
    until,
    // Reaching the floor wraps the next run back to the most recent
    // window; anything else continues one slice older.
    nextUntil: since <= DEEPER_SEARCH_FLOOR ? null : since,
  };
}

@Injectable()
export class ImportService {
  private readonly logger = new Logger(ImportService.name);
  private readonly checkpointPath: string | null;
  private readonly reviewPath: string | null;

  constructor(
    private readonly tmdbClient: TmdbClient,
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly verificationService: ImportVerificationService,
    private readonly creditsService: CreditsService,
    private readonly imdbDatasets: ImdbDatasetsService,
  ) {
    this.checkpointPath = resolveCheckpointPath(
      configService.get<string>('IMPORT_CHECKPOINT_PATH'),
    );
    const reviewPath = configService.get<string>('IMPORT_REVIEW_PATH')?.trim();
    this.reviewPath =
      reviewPath === 'off'
        ? null
        : reviewPath || join(process.cwd(), 'data', 'import-review.md');
  }

  /**
   * TMDB ids already on the review list. The good sweep skips them:
   * they already have a final disposition (a human look / the review
   * sweep), and because they are not in the DB a fresh sweep would
   * otherwise rediscover them most-voted-first and re-check the same
   * series on every run instead of advancing through the backlog.
   */
  private async readReviewListedIds(): Promise<Set<number>> {
    if (!this.reviewPath) {
      return new Set();
    }

    try {
      const text = await readFile(this.reviewPath, 'utf8');
      return new Set(parseReviewEntries(text).map((entry) => entry.tmdbId));
    } catch {
      return new Set();
    }
  }

  /** Ids that exhausted the bounded retry budget (see import-checkpoint). */
  private async readDeadIds(): Promise<Set<number>> {
    const checkpoint = await readCheckpoint(this.checkpointPath);
    return new Set(checkpoint?.deadIds ?? []);
  }

  /**
   * Which of these TMDB ids are already in the DB (chunked IN queries).
   * Every import path runs this BEFORE fetching details/verifying, so
   * re-running an import never spends TMDB/TVmaze quota on known series.
   */
  async findKnownIds(tmdbIds: number[]): Promise<Set<number>> {
    const known = new Set<number>();
    const unique = [...new Set(tmdbIds)];

    for (
      let offset = 0;
      offset < unique.length;
      offset += KNOWN_ID_CHUNK_SIZE
    ) {
      const chunk = unique.slice(offset, offset + KNOWN_ID_CHUNK_SIZE);
      const rows = await this.prisma.series.findMany({
        where: { tmdbId: { in: chunk } },
        select: { tmdbId: true },
      });

      for (const row of rows) {
        known.add(row.tmdbId);
      }
    }

    return known;
  }

  async run(): Promise<ImportSummary> {
    const limit = this.getImportLimit();
    this.logger.log(`Starting TMDB import (limit: ${limit})`);

    return this.runDiscover('import', () =>
      this.tmdbClient.fetchEndedSeries(limit),
    );
  }

  async runRated(): Promise<ImportSummary> {
    const limit = this.getRatingImportLimit();
    this.logger.log(`Starting TMDB rating import (limit: ${limit})`);

    return this.runDiscover('import:rated', () =>
      this.tmdbClient.fetchEndedSeriesByRating(limit),
    );
  }

  async probeCanceledStatusValue(): Promise<{
    ok: boolean;
    checked: number;
    statuses: string[];
  }> {
    const probe = await this.tmdbClient.verifyCanceledStatusValue();
    this.logger.log(
      `Canceled status probe (with_status=4): checked=${probe.checked} statuses=${JSON.stringify(
        probe.statuses,
      )}`,
    );

    return probe;
  }

  async runCanceled(): Promise<ImportSummary> {
    const limit = this.getImportLimit();
    this.logger.log(`Starting TMDB canceled import (limit: ${limit})`);

    return this.runDiscover('import:canceled', () =>
      this.tmdbClient.fetchCanceledSeries(limit),
    );
  }

  async runCanceledRated(): Promise<ImportSummary> {
    const limit = this.getRatingImportLimit();
    this.logger.log(`Starting TMDB canceled rating import (limit: ${limit})`);

    return this.runDiscover('import:canceled-rated', () =>
      this.tmdbClient.fetchCanceledSeriesByRating(limit),
    );
  }

  /**
   * Good finished series sweep (import:good): every Ended AND Canceled
   * series at/above the rating/vote thresholds in good-rated-import.ts,
   * most-voted first. Unlike the old top-1000-by-average rating pass,
   * nothing here is cut by rank — the only bounds are the thresholds,
   * TMDB's 500-page discover cap per status (warned about, never
   * silent), and the per-run candidate cap, whose remainder is
   * checkpointed as deferred for --resume instead of dropped.
   *
   * Safety is the shared pipeline's, unchanged: known ids are skipped
   * before any detail fetch, TMDB pacing/stop errors checkpoint the
   * unfinished ids, and each candidate still passes mapping +
   * 2-of-3 verification (OMDb tiebreaker budget included) before it
   * is upserted with imdbId + initial worthScore + episode ratings.
   *
   * Dry-run only discovers and reads the DB: it reports the candidate
   * and coverage estimate and writes nothing (no checkpoint, no
   * review entries).
   *
   * Two entry points, one pipeline, one shared checkpoint file:
   * the CLI (import:good [--dry-run|--resume]) and the admin Import
   * panel (options.onProgress set: terminal output suppressed,
   * snapshots reported, cooperative pause honored between discover
   * pages and series, per-run cap 300). A checkpoint written by one
   * is resumed by the other — never run both at the same time; the
   * panel itself runs one job at a time (409 while busy).
   */
  async runGoodRated(
    options: GoodRatedOptions = {},
  ): Promise<GoodRatedSummary> {
    const dryRun = options.dryRun ?? false;
    const limit = clampGoodRatedLimit(options.limit);
    // Admin-panel runs report snapshots and must not write the CLI's
    // pretty terminal output into the API server's stdout.
    const onSnapshot = options.onProgress;
    const print = (line: string): void => {
      if (!onSnapshot) {
        printLine(line);
      }
    };

    if (options.resume) {
      return this.resumeGoodRated(dryRun, limit);
    }

    onSnapshot?.({
      phase: 'finding',
      found: 0,
      alreadyKnown: 0,
      checked: 0,
      totalToCheck: 0,
      added: 0,
      review: 0,
      failed: 0,
      remaining: 0,
    });
    print(
      `Good finished series sweep${dryRun ? ' (dry run)' : ''}: ` +
        `Ended + Canceled, rating >= ${GOOD_RATED_MIN_VOTE_AVERAGE}, ` +
        `votes >= ${GOOD_RATED_MIN_VOTE_COUNT}, most-voted first, ` +
        `up to ${limit} checked this run`,
    );

    const byId = new Map<number, TmdbDiscoverItem>();
    // Per discover page: merge, report progress (discovery is two
    // full status sweeps, so the counter must move), and honor a
    // pause request between pages instead of after both sweeps.
    const onDiscoverPage = (items: TmdbDiscoverItem[]): void => {
      for (const item of items) {
        if (!byId.has(item.id)) {
          byId.set(item.id, item);
        }
      }

      onSnapshot?.({
        phase: 'finding',
        found: byId.size,
        alreadyKnown: 0,
        checked: 0,
        totalToCheck: 0,
        added: 0,
        review: 0,
        failed: 0,
        remaining: 0,
      });
      throwIfPaused(options);
    };

    let endedDiscovered = 0;
    let canceledDiscovered = 0;

    try {
      const ended = await this.tmdbClient.fetchGoodFinishedSeries(
        3,
        onDiscoverPage,
      );
      // Merge the returned list too, not only the per-page callback:
      // the callback exists so a mid-discovery stop keeps what was
      // found, the return value is the complete list on success.
      onDiscoverPage(ended);
      endedDiscovered = ended.length;
      print(
        `Found ${endedDiscovered} good Ended series — now checking ` +
          'Canceled…',
      );
      const canceled = await this.tmdbClient.fetchGoodFinishedSeries(
        4,
        onDiscoverPage,
      );
      onDiscoverPage(canceled);
      canceledDiscovered = canceled.length;
    } catch (error) {
      const paused = error instanceof ImportPauseSignal;

      if (!paused && !isTmdbStopError(error)) {
        throw error;
      }

      // Clean stop/pause during discovery: checkpoint whatever new
      // candidates were found so far; a later sweep rediscovers the
      // rest (known-skip makes that cheap). A paused dry run writes
      // no checkpoint, like every dry run.
      const discoveredSoFar = [...byId.values()];
      const knownIds = await this.findKnownIds(
        discoveredSoFar.map((item) => item.id),
      );
      const excludedIds = new Set([
        ...knownIds,
        ...(await this.readReviewListedIds()),
        ...(await this.readDeadIds()),
      ]);
      const remaining = selectGoodRatedCandidates(discoveredSoFar, excludedIds);
      const checkpoint = dryRun
        ? null
        : await writeCheckpoint(this.checkpointPath, {
            context: 'import:good',
            reason: paused
              ? 'paused during finding — resume to continue'
              : error.message,
            remainingIds: remaining.map((item) => item.id),
          });

      print(
        `${paused ? 'Paused' : 'Stopped'}: ${error.message}` +
          (checkpoint
            ? ` ${remaining.length} new candidates checkpointed — ` +
              're-run with --resume to process them.'
            : ' Re-run the same command later.'),
      );

      return {
        discovered: discoveredSoFar.length,
        mapped: 0,
        imported: 0,
        skipped: 0,
        failed: 0,
        importedSeries: [],
        mappingSkipped: 0,
        reviewListed: 0,
        alreadyKnown: knownIds.size,
        newCandidates: remaining.length,
        endedDiscovered,
        canceledDiscovered,
        candidatesThisRun: 0,
        deferredRemaining: remaining.length,
        runsNeeded: Math.ceil(remaining.length / limit),
        ...(paused ? { paused: true } : { stoppedReason: error.message }),
        ...(checkpoint && this.checkpointPath
          ? {
              checkpointPath: this.checkpointPath,
              checkpointRemaining: checkpoint.remainingIds.length,
            }
          : {}),
      };
    }

    const discovered = [...byId.values()];
    const knownIds = await this.findKnownIds(discovered.map((item) => item.id));
    // Review-listed and dead-lettered ids already have a final
    // disposition; excluding them is what makes a repeated good run
    // advance through the backlog like Resume does, instead of
    // re-checking the same most-voted series every time.
    const reviewListedIds = await this.readReviewListedIds();
    const deadIds = await this.readDeadIds();
    const excludedIds = new Set([...knownIds, ...reviewListedIds, ...deadIds]);
    const newCandidates = selectGoodRatedCandidates(discovered, excludedIds);
    const alreadyDispositioned = discovered.filter(
      (item) =>
        !knownIds.has(item.id) &&
        (reviewListedIds.has(item.id) || deadIds.has(item.id)),
    ).length;
    // Not discovered - newCandidates: the selection re-check can also
    // drop a below-threshold stray, which is not "already known".
    const alreadyKnown = knownIds.size;
    const candidatesThisRun = newCandidates.slice(0, limit);
    const deferredCandidates = newCandidates.slice(limit);
    const runsNeeded = Math.ceil(newCandidates.length / limit);

    print(
      `Found ${discovered.length} good finished series ` +
        `(${endedDiscovered} Ended + ${canceledDiscovered} Canceled) — ` +
        `${alreadyKnown} already in your library, ` +
        `${newCandidates.length} new to check` +
        (alreadyDispositioned > 0
          ? ` (${alreadyDispositioned} already on the review list or ` +
            'given up after repeated failures — skipped)'
          : ''),
    );

    if (dryRun) {
      print(
        `Dry run: would check ${candidatesThisRun.length} this run, ` +
          `${deferredCandidates.length} deferred to later runs ` +
          `(${runsNeeded} run(s) of ${limit} to cover all ` +
          `${newCandidates.length} new candidates). Imports will be ` +
          'at most the new-candidate count — verification rejects ' +
          'some. Nothing was imported or written.',
      );

      for (const item of candidatesThisRun.slice(0, 20)) {
        print(
          `  ${item.name} — ${item.vote_average.toFixed(1)} ` +
            `(${item.vote_count} votes)`,
        );
      }

      if (candidatesThisRun.length > 20) {
        print(`  …and ${candidatesThisRun.length - 20} more this run`);
      }

      onSnapshot?.({
        phase: 'done',
        found: discovered.length,
        alreadyKnown,
        checked: 0,
        totalToCheck: candidatesThisRun.length,
        added: 0,
        review: 0,
        failed: 0,
        remaining: deferredCandidates.length,
        deferred: deferredCandidates.length,
      });

      return {
        discovered: discovered.length,
        mapped: 0,
        imported: 0,
        skipped: 0,
        failed: 0,
        importedSeries: [],
        mappingSkipped: 0,
        reviewListed: 0,
        alreadyKnown,
        newCandidates: newCandidates.length,
        endedDiscovered,
        canceledDiscovered,
        candidatesThisRun: candidatesThisRun.length,
        deferredRemaining: deferredCandidates.length,
        runsNeeded,
        wouldCheck: candidatesThisRun.map((item) => ({
          tmdbId: item.id,
          name: item.name,
          voteAverage: item.vote_average,
          voteCount: item.vote_count,
        })),
      };
    }

    if (newCandidates.length === 0) {
      print(
        'Nothing new to check — the catalogue already covers ' +
          'every good finished series TMDB returned.',
      );
    } else {
      print(
        dim(
          `Checking ${candidatesThisRun.length} new series against ` +
            'the other sources' +
            (deferredCandidates.length > 0
              ? ` (${deferredCandidates.length} deferred to the ` +
                'checkpoint for --resume)…'
              : '…'),
        ),
      );
    }

    onSnapshot?.({
      phase: 'checking',
      found: discovered.length,
      alreadyKnown,
      checked: 0,
      totalToCheck: candidatesThisRun.length,
      added: 0,
      review: 0,
      failed: 0,
      remaining: candidatesThisRun.length,
      fetched: 0,
      deferred: deferredCandidates.length,
    });

    const importSummary = await this.importDiscovered(candidatesThisRun, {
      context: 'import:good',
      knownPreFiltered: true,
      quiet: true,
      deferredIds: deferredCandidates.map((item) => item.id),
      onSnapshot,
      progressBase: { found: discovered.length, alreadyKnown },
      shouldPause: options.shouldPause,
      onProgress: onSnapshot
        ? undefined
        : (event) => {
            if (event.outcome === 'imported') {
              print(green(`✓ Imported: ${event.name}`));
            }

            printProgress(event.done, event.total, event.name);
          },
    });
    if (!onSnapshot) {
      finishProgress();
    }

    return {
      ...importSummary,
      discovered: discovered.length,
      alreadyKnown,
      newCandidates: newCandidates.length,
      endedDiscovered,
      canceledDiscovered,
      candidatesThisRun: candidatesThisRun.length,
      deferredRemaining:
        importSummary.deferredRemaining ?? deferredCandidates.length,
      runsNeeded,
      mappingSkipped: importSummary.mappingSkipped ?? 0,
      reviewListed: importSummary.reviewListed ?? 0,
    };
  }

  /** --resume for import:good: drain the checkpoint, same per-run cap. */
  private async resumeGoodRated(
    dryRun: boolean,
    limit: number,
  ): Promise<GoodRatedSummary> {
    const info = await this.getCheckpointInfo();

    if (dryRun) {
      printLine(
        `Resume dry run — ${info.remaining} checkpointed series ` +
          `would be checked (up to ${limit} this run). ` +
          'Nothing was imported or written.',
      );
      return {
        discovered: info.remaining,
        mapped: 0,
        imported: 0,
        skipped: 0,
        failed: 0,
        importedSeries: [],
        mappingSkipped: 0,
        reviewListed: 0,
        alreadyKnown: 0,
        newCandidates: info.remaining,
        endedDiscovered: 0,
        canceledDiscovered: 0,
        candidatesThisRun: Math.min(info.remaining, limit),
        deferredRemaining: Math.max(0, info.remaining - limit),
        runsNeeded: Math.ceil(info.remaining / limit),
      };
    }

    const summary = await this.resumeCheckpoint(undefined, {
      maxCandidates: limit,
    });
    finishProgress();

    return {
      ...summary,
      alreadyKnown: summary.alreadyKnown ?? 0,
      newCandidates: summary.discovered - (summary.alreadyKnown ?? 0),
      endedDiscovered: 0,
      canceledDiscovered: 0,
      candidatesThisRun: summary.candidatesThisRun ?? summary.discovered,
      deferredRemaining: summary.deferredRemaining ?? 0,
      runsNeeded: Math.ceil((summary.checkpointRemaining ?? 0) / limit),
      mappingSkipped: summary.mappingSkipped ?? 0,
      reviewListed: summary.reviewListed ?? 0,
    };
  }

  /**
   * Discover + import, converting a TMDB stop error (403 / exhausted 429)
   * during discovery into a clean stopped summary instead of a crash.
   * No candidate ids are known yet at that point, so there is nothing to
   * checkpoint — re-running the same command later rediscovers them.
   */
  private async runDiscover(
    context: string,
    discover: () => Promise<TmdbDiscoverItem[]>,
  ): Promise<ImportSummary> {
    let discovered: TmdbDiscoverItem[];

    try {
      discovered = await discover();
    } catch (error) {
      if (!isTmdbStopError(error)) {
        throw error;
      }

      this.logger.error(
        `${context} stopped during discovery: ${error.message}. ` +
          'Nothing was imported; re-run the same command later.',
      );

      return {
        discovered: 0,
        mapped: 0,
        imported: 0,
        skipped: 0,
        failed: 0,
        importedSeries: [],
        mappingSkipped: 0,
        reviewListed: 0,
        alreadyKnown: 0,
        stoppedReason: error.message,
      };
    }

    return this.importDiscovered(discovered, { context });
  }

  /**
   * Resume an interrupted run from data/import-checkpoint.json: processes
   * exactly the checkpoint's remaining ids (known ones are skipped by the
   * usual filter) and clears them from the checkpoint as they complete.
   */
  /** Checkpoint existence/remaining for the admin Import modal. */
  async getCheckpointInfo(): Promise<{
    exists: boolean;
    remaining: number;
    context: string | null;
    updatedAt: string | null;
  }> {
    const checkpoint = await readCheckpoint(this.checkpointPath);
    const remaining = checkpoint?.remainingIds.length ?? 0;

    return {
      exists: remaining > 0,
      remaining,
      context: checkpoint?.context ?? null,
      updatedAt: checkpoint?.updatedAt ?? null,
    };
  }

  async resumeCheckpoint(
    onProgress?: ImportProgressCallback,
    options: {
      shouldPause?: () => boolean;
      maxCandidates?: number;
    } = {},
  ): Promise<ImportSummary> {
    const checkpoint = await readCheckpoint(this.checkpointPath);

    if (!checkpoint || checkpoint.remainingIds.length === 0) {
      this.logger.log('No import checkpoint to resume');
      return {
        discovered: 0,
        mapped: 0,
        imported: 0,
        skipped: 0,
        failed: 0,
        importedSeries: [],
        mappingSkipped: 0,
        reviewListed: 0,
        alreadyKnown: 0,
      };
    }

    this.logger.log(
      `Resuming checkpoint (${checkpoint.context}, ${checkpoint.reason}): ` +
        `${checkpoint.remainingIds.length} series remaining`,
    );

    onProgress?.({
      phase: 'finding',
      found: checkpoint.remainingIds.length,
      alreadyKnown: 0,
      checked: 0,
      totalToCheck: checkpoint.remainingIds.length,
      added: 0,
      review: 0,
      failed: 0,
      remaining: checkpoint.remainingIds.length,
    });

    return this.importByIds(checkpoint.remainingIds, {
      context: checkpoint.context,
      onSnapshot: onProgress,
      quiet: onProgress !== undefined,
      shouldPause: options.shouldPause,
      maxCandidates: options.maxCandidates,
    });
  }

  /**
   * Weekly check for newly finished series: discovers ended/canceled shows
   * whose finale aired inside the window (default 14 days, covering a
   * missed week plus TMDB status lag), skips ids already in the DB with a
   * single query BEFORE fetching details, and runs the rest through the
   * normal pipeline (details -> map -> verify -> upsert; unverified series
   * go to the review list, same policy as a normal import).
   *
   * Dry-run only reads: it reports the candidates and imports/writes
   * nothing (verify() is never called, so no review entries are written).
   * Windows longer than 31 days are discovered in sub-window chunks so
   * the per-status discover cap cannot silently truncate a backfill.
   * A TMDB 403/429 stops the run cleanly and checkpoints the remaining
   * candidates; `--resume` (options.resume) processes exactly those.
   */
  async runWeeklyCheck(
    options: WeeklyCheckOptions = {},
  ): Promise<WeeklyCheckSummary> {
    const sinceDays = this.getWeeklyCheckWindowDays(options.sinceDays);
    // Deeper rotation: the window comes from the saved cursor, not
    // from today (see DEEPER_SEARCH_SLICE_DAYS). The cursor advances
    // only after discovery for this window completes, below.
    const deeperWindow = options.deeperSlice
      ? deeperSearchWindow(
          (await readCheckpoint(this.checkpointPath))?.deeperNextUntil,
        )
      : null;
    const since = deeperWindow?.since ?? weeklyCheckSinceDate(sinceDays);
    const until = deeperWindow?.until ?? new Date().toISOString().slice(0, 10);
    const dryRun = options.dryRun ?? false;
    // Admin-modal runs report snapshots and must not write the CLI's
    // pretty terminal output into the API server's stdout.
    const onSnapshot = options.onProgress;
    const print = (line: string): void => {
      if (!onSnapshot) {
        printLine(line);
      }
    };

    print(formatWeeklyCheckHeader({ since, sinceDays, dryRun }));
    onSnapshot?.({
      phase: 'finding',
      found: 0,
      alreadyKnown: 0,
      checked: 0,
      totalToCheck: 0,
      added: 0,
      review: 0,
      failed: 0,
      remaining: 0,
    });

    if (options.resume) {
      const checkpoint = await readCheckpoint(this.checkpointPath);
      const remaining = checkpoint?.remainingIds ?? [];

      if (dryRun) {
        print(
          `Resume dry run — ${remaining.length} checkpointed series ` +
            'would be checked',
        );
        return {
          discovered: remaining.length,
          mapped: 0,
          imported: 0,
          skipped: 0,
          failed: 0,
          importedSeries: [],
          alreadyKnown: 0,
          newCandidates: remaining.length,
          wouldCheck: remaining.map((tmdbId) => ({ tmdbId, name: '' })),
          mappingSkipped: 0,
          reviewListed: 0,
        };
      }

      const summary = await this.resumeCheckpoint(onSnapshot, {
        shouldPause: options.shouldPause,
        maxCandidates: options.maxCandidates,
      });
      if (!onSnapshot) {
        finishProgress();
      }

      return {
        ...summary,
        alreadyKnown: summary.alreadyKnown ?? 0,
        newCandidates: summary.discovered - (summary.alreadyKnown ?? 0),
        mappingSkipped: summary.mappingSkipped ?? 0,
        reviewListed: summary.reviewListed ?? 0,
      };
    }

    // Discover in <=31-day sub-windows, sequentially: each chunk gets its
    // own 1000-per-status cap, so a long backfill window is not silently
    // truncated to its most popular finales.
    const byId = new Map<number, TmdbDiscoverItem>();

    // Per discover page: merge, report progress (finding used to sit
    // silent for a whole 31-day window), and honor a pause request
    // between pages instead of after the whole window.
    const onDiscoverPage = (items: TmdbDiscoverItem[]): void => {
      for (const item of items) {
        if (!byId.has(item.id)) {
          byId.set(item.id, item);
        }
      }

      onSnapshot?.({
        phase: 'finding',
        found: byId.size,
        alreadyKnown: 0,
        checked: 0,
        totalToCheck: 0,
        added: 0,
        review: 0,
        failed: 0,
        remaining: 0,
      });
      throwIfPaused(options);
    };

    try {
      for (const window of windowsBetween(since, until)) {
        throwIfPaused(options);
        const ended = await this.tmdbClient.fetchRecentlyEndedSeries(
          window.since,
          window.until,
          WEEKLY_CHECK_DISCOVER_LIMIT,
          onDiscoverPage,
        );
        const canceled = await this.tmdbClient.fetchRecentlyCanceledSeries(
          window.since,
          window.until,
          WEEKLY_CHECK_DISCOVER_LIMIT,
          onDiscoverPage,
        );

        for (const [label, items] of [
          ['ended', ended],
          ['canceled', canceled],
        ] as const) {
          if (items.length >= WEEKLY_CHECK_DISCOVER_LIMIT) {
            print(
              `Warning: ${label} discover hit the ` +
                `${WEEKLY_CHECK_DISCOVER_LIMIT}-item cap for ` +
                `${window.since}..${window.until} — some less popular ` +
                'series in that chunk may be missing; re-run with a ' +
                'smaller --since-days to cover it in pieces',
            );
          }

          for (const item of items) {
            if (!byId.has(item.id)) {
              byId.set(item.id, item);
            }
          }
        }

        onSnapshot?.({
          phase: 'finding',
          found: byId.size,
          alreadyKnown: 0,
          checked: 0,
          totalToCheck: 0,
          added: 0,
          review: 0,
          failed: 0,
          remaining: 0,
        });
      }
    } catch (error) {
      const paused = error instanceof ImportPauseSignal;

      if (!paused && !isTmdbStopError(error)) {
        throw error;
      }

      // Clean stop/pause: whatever was discovered so far is
      // checkpointed so Resume can process it without rediscovering.
      // Series in windows not yet discovered are not lost either — a
      // later deeper/weekly run rediscovers them (known-skip makes
      // that cheap), which the modal text says out loud.
      const discoveredSoFar = [...byId.values()];
      const knownIds = await this.findKnownIds(
        discoveredSoFar.map((item) => item.id),
      );
      const remainingIds = discoveredSoFar
        .filter((item) => !knownIds.has(item.id))
        .sort(
          (a, b) =>
            (b.popularity ?? 0) - (a.popularity ?? 0) ||
            b.vote_count - a.vote_count,
        )
        .map((item) => item.id);
      const checkpoint = dryRun
        ? null
        : await writeCheckpoint(this.checkpointPath, {
            context: 'weekly',
            reason: paused
              ? 'paused during finding — resume to continue'
              : error.message,
            remainingIds,
          });

      print(
        `${paused ? 'Paused' : 'Stopped'}: ${error.message}` +
          (checkpoint
            ? ` ${remainingIds.length} discovered series checkpointed — ` +
              're-run with --resume to process them.'
            : ' Re-run the same command later.'),
      );

      return {
        discovered: discoveredSoFar.length,
        mapped: 0,
        imported: 0,
        skipped: 0,
        failed: 0,
        importedSeries: [],
        alreadyKnown: knownIds.size,
        newCandidates: remainingIds.length,
        mappingSkipped: 0,
        reviewListed: 0,
        windowSince: since,
        windowUntil: until,
        ...(paused
          ? {
              paused: true,
              candidatesThisRun: 0,
              deferredRemaining: remainingIds.length,
            }
          : { stoppedReason: error.message }),
        ...(checkpoint && this.checkpointPath
          ? {
              checkpointPath: this.checkpointPath,
              checkpointRemaining: checkpoint.remainingIds.length,
            }
          : {}),
      };
    }

    // Discovery for this window completed: advance the deeper
    // rotation cursor now. Candidates are checkpointed by the
    // pipeline below (cap/pause/failures), so moving the cursor
    // before checking loses nothing — Resume owns the backlog.
    // A dry run never advances it.
    if (deeperWindow && !dryRun) {
      await writeCheckpoint(this.checkpointPath, {
        context: 'deeper',
        reason: `deeper search covered finales ${since} to ${until}`,
        remainingIds: [],
        deeperNextUntil: deeperWindow.nextUntil,
      });
    }

    const discovered = [...byId.values()];
    const knownIds = await this.findKnownIds(discovered.map((item) => item.id));
    // Most popular first, so a per-run cap checks the series people are
    // most likely to look for and defers the long tail. Discover already
    // sorts each window/status by popularity, but merging windows loses
    // that order — restore it here (vote count breaks ties / stands in
    // when popularity is absent).
    const newCandidates = discovered
      .filter((item) => !knownIds.has(item.id))
      .sort(
        (a, b) =>
          (b.popularity ?? 0) - (a.popularity ?? 0) ||
          b.vote_count - a.vote_count,
      );
    const alreadyKnown = discovered.length - newCandidates.length;
    // Per-run cap (admin jobs): the remainder is NOT dropped — it is
    // checkpointed as deferred and Resume (or the next deeper run,
    // via known-skip rediscovery) continues through the backlog.
    const maxCandidates =
      options.maxCandidates && options.maxCandidates > 0
        ? Math.floor(options.maxCandidates)
        : null;
    const candidatesThisRun = maxCandidates
      ? newCandidates.slice(0, maxCandidates)
      : newCandidates;
    const deferredCandidates = maxCandidates
      ? newCandidates.slice(maxCandidates)
      : [];

    print(
      `Found ${discovered.length} recently finished series — ` +
        `${alreadyKnown} already in your library, ${newCandidates.length} ` +
        `new to check`,
    );

    if (dryRun) {
      const wouldCheck = newCandidates.map((item) => ({
        tmdbId: item.id,
        name: item.name,
      }));
      const summary: WeeklyCheckSummary = {
        discovered: discovered.length,
        mapped: 0,
        imported: 0,
        skipped: 0,
        failed: 0,
        importedSeries: [],
        alreadyKnown,
        newCandidates: newCandidates.length,
        windowSince: since,
        windowUntil: until,
        wouldCheck,
        mappingSkipped: 0,
        reviewListed: 0,
      };

      return summary;
    }

    if (newCandidates.length > 0) {
      print(dim('Checking each new series against the other sources…'));
    }

    const onProgress = onSnapshot
      ? undefined
      : (event: ImportProgressEvent): void => {
          if (event.outcome === 'imported') {
            printLine(green(`✓ Imported: ${event.name}`));
          }

          printProgress(event.done, event.total, event.name);
        };

    onSnapshot?.({
      phase: 'checking',
      found: discovered.length,
      alreadyKnown,
      checked: 0,
      totalToCheck: candidatesThisRun.length,
      added: 0,
      review: 0,
      failed: 0,
      remaining: candidatesThisRun.length,
      fetched: 0,
      deferred: deferredCandidates.length,
    });

    const importSummary = await this.importDiscovered(candidatesThisRun, {
      context: 'weekly',
      knownPreFiltered: true,
      onProgress,
      onSnapshot,
      progressBase: { found: discovered.length, alreadyKnown },
      quiet: true,
      shouldPause: options.shouldPause,
      deferredIds: deferredCandidates.map((item) => item.id),
    });
    if (!onSnapshot) {
      finishProgress();
    }

    const summary: WeeklyCheckSummary = {
      ...importSummary,
      discovered: discovered.length,
      alreadyKnown,
      newCandidates: newCandidates.length,
      windowSince: since,
      windowUntil: until,
      // Stage split, counted directly in importDetails: mapping failures
      // never reach verification, verification failures go to the review
      // list. Exact even when an upsert fails (that lands in `failed`).
      mappingSkipped: importSummary.mappingSkipped ?? 0,
      reviewListed: importSummary.reviewListed ?? 0,
    };

    return summary;
  }

  private getWeeklyCheckWindowDays(sinceDays?: number): number {
    if (!sinceDays || !Number.isFinite(sinceDays) || sinceDays <= 0) {
      return DEFAULT_WEEKLY_CHECK_DAYS;
    }

    return Math.min(Math.floor(sinceDays), MAX_WEEKLY_CHECK_DAYS);
  }

  /**
   * One-off exception path (ticket 29c): import a single series by TMDB id,
   * waiving only the listed TVmaze fields. Used for Fargo (status) and
   * Attack on Titan (episodeCount — TMDB 87 vs TVmaze 89, which counts two
   * specials; all other fields agree). The caller is expected to hardcode
   * the id and the waived fields.
   */
  async runForcedImport(
    tmdbId: number,
    waivedFields: VerificationIssue['field'][] = ['status'],
  ): Promise<ImportSummary> {
    this.logger.log(`Starting forced TMDB import for series ${tmdbId}`);

    const summary: ImportSummary = {
      discovered: 1,
      mapped: 0,
      imported: 0,
      skipped: 0,
      failed: 0,
      importedSeries: [],
    };

    let details: TmdbSeriesDetailsWithCredits;

    try {
      details = await this.tmdbClient.fetchSeriesDetailsWithCredits(tmdbId);
    } catch (error) {
      summary.failed += 1;
      summary.failedIds = [tmdbId];

      if (isTmdbStopError(error)) {
        summary.stoppedReason = error.message;
        const checkpoint = await writeCheckpoint(this.checkpointPath, {
          context: 'forced-import',
          reason: error.message,
          remainingIds: [tmdbId],
          failedIds: [tmdbId],
        });

        if (checkpoint && this.checkpointPath) {
          summary.checkpointPath = this.checkpointPath;
          summary.checkpointRemaining = checkpoint.remainingIds.length;
        }
      }

      this.logger.error(
        `Failed to fetch TMDB series ${tmdbId}: ${getErrorMessage(error)}`,
      );

      return summary;
    }

    const result = mapTmdbSeries(details);

    if (!result.ok) {
      summary.skipped += 1;
      this.logger.warn(
        `Skipping TMDB series ${result.tmdbId}: ${result.reason}`,
      );

      return summary;
    }

    summary.mapped = 1;

    const verification = await this.verificationService.verify(result.data);
    const blockingIssues = verification.ok
      ? []
      : verification.issues.filter(
          (issue) => !waivedFields.includes(issue.field),
        );

    if (blockingIssues.length > 0) {
      summary.skipped += 1;
      this.logger.warn(
        `Skipping forced TMDB series ${tmdbId}: verification failed (${blockingIssues
          .map((issue) => issue.field)
          .join(', ')})`,
      );

      return summary;
    }

    if (!verification.ok) {
      this.logger.warn(
        `Allowing TMDB series ${tmdbId} despite the TVmaze ${waivedFields.join(
          ', ',
        )} mismatch (one-off exception)`,
      );
    }

    try {
      const genreIds = await this.ensureGenres(result.data.genres);
      const networkIds = await this.ensureNetworks(result.data.networks);
      const record = await this.upsertSeries(result.data, genreIds, networkIds);

      await this.creditsService.upsertCreditsForSeries(
        record.id,
        result.data.credits,
      );
      await this.applyImdbRatingsSafely([
        {
          id: record.id,
          imdbId: result.data.externalIds?.imdbId ?? null,
        },
      ]);

      summary.imported = 1;
      (summary.importedSeries ??= []).push({
        tmdbId: result.data.tmdbId,
        name: result.data.title,
      });
    } catch (error) {
      summary.failed += 1;
      this.logger.error(
        `Failed to import TMDB series ${tmdbId}: ${getErrorMessage(error)}`,
      );
    }

    this.logger.log(
      `Forced import complete for TMDB series ${tmdbId}: ${JSON.stringify(
        summary,
      )}`,
    );

    return summary;
  }

  async importByIds(
    tmdbIds: number[],
    options: ImportDiscoveredOptions = {},
  ): Promise<ImportSummary> {
    const uniqueIds = [...new Set(tmdbIds)];
    this.logger.log(
      `Starting targeted TMDB import for ${uniqueIds.length} series`,
    );

    const summary: ImportSummary = {
      discovered: uniqueIds.length,
      mapped: 0,
      imported: 0,
      skipped: 0,
      failed: 0,
      importedSeries: [],
      mappingSkipped: 0,
      reviewListed: 0,
      alreadyKnown: 0,
    };

    const knownIds = options.knownPreFiltered
      ? new Set<number>()
      : await this.findKnownIds(uniqueIds);
    const deadIds = await this.readDeadIds();
    const newIds = uniqueIds.filter(
      (id) => !knownIds.has(id) && !deadIds.has(id),
    );
    summary.alreadyKnown = uniqueIds.length - newIds.length;
    // Per-run cap (admin Resume): checkpoint order is preserved (a
    // deeper run checkpoints its remainder most-popular-first), and
    // ids past the cap stay checkpointed as deferred for the next run.
    const maxCandidates =
      options.maxCandidates && options.maxCandidates > 0
        ? Math.floor(options.maxCandidates)
        : null;
    const candidateIds = maxCandidates
      ? newIds.slice(0, maxCandidates)
      : newIds;
    const deferredIds = [
      ...(maxCandidates ? newIds.slice(maxCandidates) : []),
      ...(options.deferredIds ?? []),
    ].filter((id) => !deadIds.has(id));

    const state: ImportRunState = {
      candidateIds,
      checkedIds: new Set<number>(),
      fetchedIds: new Set<number>(),
      deferredIds,
      // Known and dead-lettered ids count as completed so a resume
      // clears them from the checkpoint's remaining list.
      completedIds: new Set([...knownIds, ...deadIds]),
      failedIds: [],
      retryIds: [],
    };

    return this.runPipeline(candidateIds, summary, state, options);
  }

  /**
   * Import a series that has already passed verification (used by the
   * re-verify batch script). Upserts by tmdbId, so it is idempotent.
   */
  async importVerified(
    series: SeriesImportData,
  ): Promise<{ imported: boolean; id: number | null }> {
    try {
      const genreIds = await this.ensureGenres(series.genres);
      const networkIds = await this.ensureNetworks(series.networks);
      const record = await this.upsertSeries(series, genreIds, networkIds);

      await this.creditsService.upsertCreditsForSeries(
        record.id,
        series.credits,
      );
      await this.applyImdbRatingsSafely([
        { id: record.id, imdbId: series.externalIds?.imdbId ?? null },
      ]);

      return { imported: true, id: record.id };
    } catch (error) {
      this.logger.error(
        `Failed to import TMDB series ${series.tmdbId}: ${getErrorMessage(
          error,
        )}`,
      );

      return { imported: false, id: null };
    }
  }

  private async importDiscovered(
    discovered: TmdbDiscoverItem[],
    options: ImportDiscoveredOptions = {},
  ): Promise<ImportSummary> {
    const byId = new Map<number, TmdbDiscoverItem>();

    for (const item of discovered) {
      if (!byId.has(item.id)) {
        byId.set(item.id, item);
      }
    }

    const unique = [...byId.values()];
    const summary: ImportSummary = {
      discovered: unique.length,
      mapped: 0,
      imported: 0,
      skipped: 0,
      failed: 0,
      importedSeries: [],
      mappingSkipped: 0,
      reviewListed: 0,
      alreadyKnown: 0,
    };

    // Skip known ids BEFORE fetching details/verifying — re-running an
    // import must not spend TMDB/TVmaze quota on series already stored.
    const knownIds = options.knownPreFiltered
      ? new Set<number>()
      : await this.findKnownIds(unique.map((item) => item.id));
    const deadIds = await this.readDeadIds();
    const candidateIds = unique
      .map((item) => item.id)
      .filter((id) => !knownIds.has(id) && !deadIds.has(id));
    summary.alreadyKnown = unique.length - candidateIds.length;

    if (summary.alreadyKnown > 0 && !options.quiet) {
      this.logger.log(
        `Skipping ${summary.alreadyKnown} series already in the DB`,
      );
    }

    const state: ImportRunState = {
      candidateIds,
      checkedIds: new Set<number>(),
      fetchedIds: new Set<number>(),
      deferredIds: (options.deferredIds ?? []).filter((id) => !deadIds.has(id)),
      completedIds: new Set([...knownIds, ...deadIds]),
      failedIds: [],
      retryIds: [],
    };

    return this.runPipeline(candidateIds, summary, state, options);
  }

  /**
   * Shared pipeline: fetch details -> map -> verify -> upsert, with
   * checkpoint bookkeeping. A TMDB stop error (403 / exhausted 429)
   * anywhere in the pipeline stops cleanly: every candidate without a
   * final disposition is checkpointed for --resume. Transient failures
   * (detail fetch, TVmaze lookup) are checkpointed the same way.
   */
  /** Admin-modal snapshot from the live summary/state (no-op for CLI). */
  private emitSnapshot(
    options: ImportDiscoveredOptions,
    summary: ImportSummary,
    state: ImportRunState,
    phase: ImportPhase,
  ): void {
    if (!options.onSnapshot) {
      return;
    }

    const totalToCheck = state.candidateIds.length;
    const checked = state.checkedIds.size;
    const snapshot: ImportProgressSnapshot = {
      phase,
      found: options.progressBase?.found ?? summary.discovered,
      alreadyKnown:
        options.progressBase?.alreadyKnown ?? summary.alreadyKnown ?? 0,
      checked,
      totalToCheck,
      added: summary.imported,
      review: summary.reviewListed ?? 0,
      failed: summary.failed,
      remaining: Math.max(0, totalToCheck - checked),
      fetched: state.fetchedIds.size,
      deferred: state.deferredIds.length,
    };

    if (summary.stoppedReason) {
      snapshot.stoppedReason = summary.stoppedReason;
    }

    options.onSnapshot(snapshot);
  }

  private async runPipeline(
    candidateIds: number[],
    summary: ImportSummary,
    state: ImportRunState,
    options: ImportDiscoveredOptions,
  ): Promise<ImportSummary> {
    this.emitSnapshot(options, summary, state, 'checking');

    // Checkpoint every candidate up front: pause, a TMDB stop, or a
    // server restart at any later point then leaves Resume the exact
    // unfinished ids. Finalize clears the ids this run completes.
    if (
      this.checkpointPath &&
      candidateIds.length + state.deferredIds.length > 0
    ) {
      try {
        await writeCheckpoint(this.checkpointPath, {
          context: options.context ?? 'import',
          reason: 'in progress — checkpointed so pause/restart can resume',
          remainingIds: [...candidateIds, ...state.deferredIds],
        });
      } catch (error) {
        this.logger.warn(
          `Could not write import checkpoint: ${getErrorMessage(error)}`,
        );
      }
    }

    try {
      throwIfPaused(options);
      const details = await this.fetchDetails(
        candidateIds,
        summary,
        state,
        options,
      );
      await this.importDetails(details, summary, state, options);
    } catch (error) {
      if (error instanceof ImportPauseSignal) {
        summary.paused = true;
        this.logger.log(
          'Import paused by admin. Remaining candidates are ' +
            'checkpointed — Resume continues them.',
        );
      } else if (!isTmdbStopError(error)) {
        throw error;
      } else {
        summary.stoppedReason = error.message;
        this.emitSnapshot(options, summary, state, 'stopped');
        this.logger.error(
          `Import stopped: ${error.message}. Remaining candidates are ` +
            'checkpointed — re-run with --resume to continue.',
        );
      }
    }

    await this.finalizeCheckpoint(summary, state, options);
    this.emitSnapshot(
      options,
      summary,
      state,
      summary.paused ? 'paused' : summary.stoppedReason ? 'stopped' : 'done',
    );

    if (!options.quiet) {
      this.logger.log(`TMDB import complete: ${JSON.stringify(summary)}`);
    }

    return summary;
  }

  /**
   * Persist unfinished ids (stopped / failed / transient-retry) to the
   * checkpoint and clear ids this run completed from any older checkpoint.
   */
  private async finalizeCheckpoint(
    summary: ImportSummary,
    state: ImportRunState,
    options: ImportDiscoveredOptions,
  ): Promise<void> {
    const failedIds = [...new Set([...state.failedIds, ...state.retryIds])];

    // Bounded retries: count this run's failures against each id's
    // persisted attempt budget. An id that keeps failing (permanent
    // detail-fetch error, deterministic upsert failure, a source that
    // stays down) is dead-lettered at the cap instead of sitting at
    // the front of every resume forever and blocking the backlog
    // behind it. Dead ids stay recorded in the checkpoint file so
    // later sweeps skip them; nothing else is lost — every other
    // candidate keeps its exact checkpoint place.
    const existing = await readCheckpoint(this.checkpointPath);
    const attempts: Record<string, number> = { ...(existing?.attempts ?? {}) };
    const droppedIds: number[] = [];

    // A TMDB stop error (403 / exhausted 429) is the source refusing
    // everyone, not this series failing — it must not burn the
    // series' retry budget.
    for (const id of summary.stoppedReason ? [] : failedIds) {
      attempts[String(id)] = (attempts[String(id)] ?? 0) + 1;

      if (attempts[String(id)] >= MAX_IMPORT_ATTEMPTS) {
        droppedIds.push(id);
      }
    }

    if (droppedIds.length > 0) {
      summary.retryDroppedIds = droppedIds;
      this.logger.warn(
        `Giving up on ${droppedIds.length} series after ` +
          `${MAX_IMPORT_ATTEMPTS} failed attempts (TMDB ids: ` +
          `${droppedIds.join(', ')}) — saved in the checkpoint's ` +
          'dead list so later imports skip them',
      );
    }

    const dropped = new Set(droppedIds);
    const remainingIds = [
      ...state.candidateIds.filter(
        (id) => !state.completedIds.has(id) && !dropped.has(id),
      ),
      ...state.deferredIds.filter((id) => !dropped.has(id)),
    ];

    if (state.deferredIds.length > 0) {
      summary.candidatesThisRun = state.candidateIds.length;
      summary.deferredRemaining = state.deferredIds.length;
    }

    if (summary.paused) {
      summary.candidatesThisRun = state.candidateIds.length;
    }

    if (failedIds.length > 0) {
      summary.failedIds = [...new Set(state.failedIds)];
      summary.retryQueuedIds = [...new Set(state.retryIds)];
    }

    if (!this.checkpointPath) {
      return;
    }

    try {
      if (remainingIds.length > 0 || droppedIds.length > 0) {
        const checkpoint = await writeCheckpoint(this.checkpointPath, {
          context: options.context ?? 'import',
          reason: summary.paused
            ? 'paused by admin — resume to continue'
            : (summary.stoppedReason ??
              (remainingIds.length === state.deferredIds.length &&
              state.deferredIds.length > 0
                ? 'per-run cap reached — remaining candidates saved ' +
                  'for the next run'
                : 'transient failures queued for retry')),
          remainingIds,
          failedIds: failedIds.filter((id) => !dropped.has(id)),
          attempts,
          deadIds: droppedIds,
        });

        if (checkpoint) {
          summary.checkpointPath = this.checkpointPath;
          summary.checkpointRemaining = checkpoint.remainingIds.length;
        }
      }

      const left = await clearCheckpointIds(this.checkpointPath, [
        ...state.completedIds,
        ...droppedIds,
      ]);

      // The early in-progress checkpoint means the write above merged
      // with ids this run then completed; report what actually remains
      // in the file, not the pre-clear merge.
      if (summary.checkpointRemaining !== undefined || left) {
        summary.checkpointPath = this.checkpointPath;
        summary.checkpointRemaining = left?.remainingIds.length ?? 0;
      }
    } catch (error) {
      this.logger.warn(
        `Could not update import checkpoint: ${getErrorMessage(error)}`,
      );
    }
  }

  private async importDetails(
    details: TmdbSeriesDetailsWithCredits[],
    summary: ImportSummary,
    state: ImportRunState,
    options: ImportDiscoveredOptions = {},
  ): Promise<ImportSummary> {
    const mapped: SeriesImportData[] = [];
    const onProgress = options.onProgress;
    const quiet = options.quiet ?? false;
    let done = 0;
    const total = details.length;

    for (const detail of details) {
      const result = mapTmdbSeries(detail);

      if (!result.ok) {
        summary.skipped += 1;
        summary.mappingSkipped = (summary.mappingSkipped ?? 0) + 1;
        state.completedIds.add(detail.id);
        state.checkedIds.add(detail.id);
        this.emitSnapshot(options, summary, state, 'checking');
        done += 1;
        onProgress?.({
          done,
          total,
          name: detail.name,
          outcome: 'skipped',
        });

        if (!quiet) {
          this.logger.warn(
            `Skipping TMDB series ${result.tmdbId}: ${result.reason}`,
          );
        }

        continue;
      }

      mapped.push(result.data);
    }

    summary.mapped = mapped.length;

    // One IMDb dataset stream for the whole batch: IMDb is the third
    // verification source (any 2 of TMDB / TVmaze / IMDb must agree the
    // show finished). A missing dataset means no IMDb vote — the
    // TVmaze-only rule still applies.
    throwIfPaused(options);
    const endYears = await this.loadImdbEndYears(mapped);

    const verified: SeriesImportData[] = [];

    for (const series of mapped) {
      throwIfPaused(options);
      const imdbId = series.externalIds?.imdbId ?? null;
      let verification;

      try {
        verification = await withTimeout(
          this.verificationService.verify(series, {
            imdbEndYear: imdbId ? (endYears.get(imdbId) ?? null) : null,
          }),
          options.seriesTimeoutMs ?? SERIES_VERIFY_TIMEOUT_MS,
          `Verification for TMDB series ${series.tmdbId}`,
        );
      } catch (error) {
        // One series must never park or crash the whole run: a verify
        // timeout / unexpected failure queues it in the checkpoint as
        // a transient failure and checking continues with the next.
        summary.failed += 1;
        state.retryIds.push(series.tmdbId);
        state.checkedIds.add(series.tmdbId);
        this.emitSnapshot(options, summary, state, 'checking');
        done += 1;
        onProgress?.({
          done,
          total,
          name: series.title,
          outcome: 'failed',
        });
        this.logger.warn(
          `Verification failed for TMDB series ${series.tmdbId} ` +
            `(${getErrorMessage(error)}) — queued for retry via checkpoint`,
        );
        continue;
      }

      if (!verification.ok && verification.transient) {
        // TVmaze lookup itself failed: no review entry was written. Queue
        // the id in the checkpoint for --resume instead of counting it as
        // review-listed.
        summary.failed += 1;
        state.retryIds.push(series.tmdbId);
        state.checkedIds.add(series.tmdbId);
        this.emitSnapshot(options, summary, state, 'checking');
        done += 1;
        onProgress?.({
          done,
          total,
          name: series.title,
          outcome: 'failed',
        });

        if (!quiet) {
          this.logger.warn(
            `TVmaze lookup failed for TMDB series ${series.tmdbId} ` +
              `(${verification.lookupError ?? 'transient error'}) — ` +
              'queued for retry via checkpoint',
          );
        }

        continue;
      }

      if (!verification.ok) {
        summary.skipped += 1;
        summary.reviewListed = (summary.reviewListed ?? 0) + 1;
        state.completedIds.add(series.tmdbId);
        state.checkedIds.add(series.tmdbId);
        this.emitSnapshot(options, summary, state, 'checking');
        done += 1;
        onProgress?.({
          done,
          total,
          name: series.title,
          outcome: 'review',
        });

        if (!quiet) {
          this.logger.warn(
            `Skipping TMDB series ${series.tmdbId}: verification failed (${verification.issues
              .map((issue) => issue.field)
              .join(', ')})`,
          );
        }

        continue;
      }

      verified.push(series);
      state.checkedIds.add(series.tmdbId);
      this.emitSnapshot(options, summary, state, 'checking');
    }

    if (!quiet) {
      this.logger.log(
        `Verified ${verified.length} of ${mapped.length} mapped series`,
      );
    }

    this.emitSnapshot(options, summary, state, 'adding');

    const genreIds = await this.ensureGenres(
      verified.flatMap((series) => series.genres),
    );
    const networkIds = await this.ensureNetworks(
      verified.flatMap((series) => series.networks),
    );

    const importedRecords: ImdbRatingsTarget[] = [];

    try {
      for (const series of verified) {
        throwIfPaused(options);

        try {
          const record = await this.upsertSeries(series, genreIds, networkIds);
          await this.creditsService.upsertCreditsForSeries(
            record.id,
            series.credits,
          );
          importedRecords.push({
            id: record.id,
            imdbId: series.externalIds?.imdbId ?? null,
          });
          summary.imported += 1;
          state.completedIds.add(series.tmdbId);
          this.emitSnapshot(options, summary, state, 'adding');
          (summary.importedSeries ??= []).push({
            tmdbId: series.tmdbId,
            name: series.title,
          });
          done += 1;
          onProgress?.({
            done,
            total,
            name: series.title,
            outcome: 'imported',
          });
        } catch (error) {
          summary.failed += 1;
          state.failedIds.push(series.tmdbId);
          this.emitSnapshot(options, summary, state, 'adding');
          done += 1;
          onProgress?.({
            done,
            total,
            name: series.title,
            outcome: 'failed',
          });
          this.logger.error(
            `Failed to import TMDB series ${series.tmdbId}: ${getErrorMessage(
              error,
            )}`,
          );
        }
      }
    } finally {
      // IMDb ratings + episode ratings + final worth score for what
      // this batch imported — also on pause, so completed series are
      // never left with the provisional TMDB-only score. Datasets are
      // only read when already cached (never downloaded mid-import);
      // the worth-score backfill script fills any gaps later.
      await this.applyImdbRatingsSafely(importedRecords);
    }

    return summary;
  }

  /**
   * IMDb rating/episode application must never fail an import: the
   * series is stored with its TMDB-based initial score either way,
   * and the backfill script can fill IMDb data later.
   */
  private async applyImdbRatingsSafely(
    records: ImdbRatingsTarget[],
  ): Promise<void> {
    if (records.length === 0) {
      return;
    }

    try {
      await applyImdbRatings(this.prisma, this.imdbDatasets, records);
    } catch (error) {
      this.logger.warn(
        `IMDb ratings not applied for ${records.length} imported ` +
          `series: ${getErrorMessage(error)} — run the worth-score ` +
          'backfill to fill them',
      );
    }
  }

  /**
   * Batch-loads IMDb end years for a whole import batch with ONE dataset
   * stream — never per series. Returns an empty map when no series has an
   * IMDb id, when the dataset file is not cached (it is never downloaded
   * from an import run), or when the stream fails.
   */
  private async loadImdbEndYears(
    series: SeriesImportData[],
  ): Promise<Map<string, number | null>> {
    const imdbIds = new Set<string>();

    for (const item of series) {
      const imdbId = item.externalIds?.imdbId;

      if (imdbId) {
        imdbIds.add(imdbId);
      }
    }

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

  private async fetchDetails(
    candidateIds: number[],
    summary: ImportSummary,
    state: ImportRunState,
    options: ImportDiscoveredOptions = {},
  ): Promise<TmdbSeriesDetailsWithCredits[]> {
    const details: TmdbSeriesDetailsWithCredits[] = [];

    for (
      let offset = 0;
      offset < candidateIds.length;
      offset += DETAIL_BATCH_SIZE
    ) {
      throwIfPaused(options);
      const batch = candidateIds.slice(offset, offset + DETAIL_BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map((id) =>
          withTimeout(
            this.tmdbClient.fetchSeriesDetailsWithCredits(id),
            options.seriesTimeoutMs ?? SERIES_DETAIL_TIMEOUT_MS,
            `Detail fetch for TMDB series ${id}`,
          ),
        ),
      );

      let stopError: unknown = null;

      results.forEach((result, index) => {
        // Every settled fetch moves the modal's fetched counter. This
        // is the fix for "stuck at 1 of 1616": detail fetching for ALL
        // candidates runs before verification, and only failures used
        // to emit progress, so a healthy run looked frozen for the
        // whole fetch stage (~3 paced TMDB requests per series).
        state.fetchedIds.add(batch[index]);

        if (result.status === 'fulfilled') {
          details.push(result.value);
          this.emitSnapshot(options, summary, state, 'checking');
          return;
        }

        summary.failed += 1;
        state.failedIds.push(batch[index]);
        state.checkedIds.add(batch[index]);
        this.emitSnapshot(options, summary, state, 'checking');

        if (isTmdbStopError(result.reason)) {
          stopError = result.reason;
        }

        if (!options.quiet) {
          this.logger.warn(
            `Failed to fetch TMDB series ${batch[index]}: ${getErrorMessage(
              result.reason,
            )}`,
          );
        }
      });

      if (stopError) {
        // 403 / exhausted 429: stop now instead of hammering TMDB with
        // the remaining batches. runPipeline checkpoints every candidate
        // without a final disposition (including details already fetched
        // but not yet imported — they are simply refetched on resume).
        throw stopError;
      }

      if (offset + DETAIL_BATCH_SIZE < candidateIds.length) {
        await delay(BATCH_DELAY_MS);
      }
    }

    return details;
  }

  private async ensureGenres(
    genres: ImportGenre[],
  ): Promise<Map<string, number>> {
    const unique = new Map<string, ImportGenre>();

    for (const genre of genres) {
      unique.set(genre.name, genre);
    }

    const ids = new Map<string, number>();

    for (const genre of unique.values()) {
      const row = await this.prisma.genre.upsert({
        where: { name: genre.name },
        update: { slug: genre.slug },
        create: { name: genre.name, slug: genre.slug },
      });
      ids.set(genre.name, row.id);
    }

    return ids;
  }

  private async ensureNetworks(
    networks: ImportNetwork[],
  ): Promise<Map<number, number>> {
    const unique = new Map<number, ImportNetwork>();

    for (const network of networks) {
      unique.set(network.tmdbId, network);
    }

    const ids = new Map<number, number>();

    for (const network of unique.values()) {
      const id = await this.ensureNetwork(network);
      ids.set(network.tmdbId, id);
    }

    return ids;
  }

  private async ensureNetwork(network: ImportNetwork): Promise<number> {
    const byName = await this.prisma.network.findUnique({
      where: { name: network.name },
    });

    if (byName) {
      const slug = await this.uniqueNetworkSlug(network.slug, byName.tmdbId);

      if (byName.slug !== slug || byName.logoPath !== network.logoPath) {
        await this.prisma.network.update({
          where: { id: byName.id },
          data: {
            slug,
            logoPath: network.logoPath,
          },
        });
      }

      return byName.id;
    }

    const slug = await this.uniqueNetworkSlug(network.slug, network.tmdbId);
    const byTmdbId = await this.prisma.network.findUnique({
      where: { tmdbId: network.tmdbId },
    });

    if (byTmdbId) {
      const updated = await this.prisma.network.update({
        where: { id: byTmdbId.id },
        data: {
          name: network.name,
          slug,
          logoPath: network.logoPath,
        },
      });

      return updated.id;
    }

    const created = await this.prisma.network.create({
      data: {
        tmdbId: network.tmdbId,
        name: network.name,
        slug,
        logoPath: network.logoPath,
      },
    });

    return created.id;
  }

  private async uniqueNetworkSlug(
    base: string,
    tmdbId: number,
  ): Promise<string> {
    let candidate = base;
    let attempt = 0;

    while (true) {
      const existing = await this.prisma.network.findUnique({
        where: { slug: candidate },
        select: { tmdbId: true },
      });

      if (!existing || existing.tmdbId === tmdbId) {
        return candidate;
      }

      attempt += 1;
      candidate =
        attempt === 1 ? `${base}-${tmdbId}` : `${base}-${tmdbId}-${attempt}`;
    }
  }

  private async upsertSeries(
    series: SeriesImportData,
    genreIds: Map<string, number>,
    networkIds: Map<number, number>,
  ): Promise<{ id: number }> {
    const genres = series.genres.map((genre) => {
      const id = genreIds.get(genre.name);

      if (!id) {
        throw new Error(`Genre was not persisted: ${genre.name}`);
      }

      return { id };
    });

    const networks = series.networks.map((network) => {
      const id = networkIds.get(network.tmdbId);

      if (!id) {
        throw new Error(`Network was not persisted: ${network.name}`);
      }

      return { id };
    });

    const seasons = series.seasons.map((season) => ({
      seasonNumber: season.seasonNumber,
      episodeCount: season.episodeCount,
      airDate: season.airDate,
      posterPath: season.posterPath,
    }));
    const seasonsCreate = seasons.length > 0 ? { create: seasons } : {};

    // Exact IMDb id from TMDB external_ids. A clash with a different
    // series (bad TMDB data) drops the id instead of failing the
    // import on the unique index; the backfill reports unmatched ids.
    let imdbId = series.externalIds?.imdbId ?? null;

    if (imdbId) {
      const clash = await this.prisma.series.findUnique({
        where: { imdbId },
        select: { tmdbId: true },
      });

      if (clash && clash.tmdbId !== series.tmdbId) {
        this.logger.warn(
          `IMDb id ${imdbId} already belongs to TMDB series ` +
            `${clash.tmdbId}; not assigning it to ${series.tmdbId}`,
        );
        imdbId = null;
      }
    }

    // Provisional TMDB-only score so the series is never scoreless;
    // applyImdbRatingsSafely recomputes with IMDb + site votes right
    // after the batch upserts.
    const initialScore = computeWorthScore({
      tmdb: { rating: series.voteAverage, votes: series.voteCount },
    });

    const data = {
      title: series.title,
      originalTitle: series.originalTitle,
      originalLanguage: series.originalLanguage,
      originCountry: series.originCountry,
      persianTitle: series.persianTitle,
      overview: series.overview,
      overviewFa: series.overviewFa,
      type: series.type,
      status: series.status,
      firstAirYear: series.firstAirYear,
      lastAirYear: series.lastAirYear,
      seasonCount: series.seasonCount,
      episodeCount: series.episodeCount,
      episodeRuntime: series.episodeRuntime,
      voteAverage: series.voteAverage,
      voteCount: series.voteCount,
      imdbId,
      externalScore: initialScore.externalScore,
      worthScore: initialScore.score,
      posterPath: series.posterPath,
      backdropPath: series.backdropPath,
      trailerSite: series.trailer?.site ?? null,
      trailerKey: series.trailer?.key ?? null,
      trailerType: series.trailer?.type ?? null,
    };

    const record = await this.prisma.series.upsert({
      where: { tmdbId: series.tmdbId },
      create: {
        tmdbId: series.tmdbId,
        ...data,
        genres: { connect: genres },
        networks: { connect: networks },
        seasons: seasonsCreate,
      },
      update: {
        ...data,
        // A re-import whose TMDB payload lacks language/country must
        // not erase values an earlier import or backfill stored
        // (undefined = leave unchanged). Persian fields are never
        // supplied by the importer, so they are never overwritten.
        originalLanguage: series.originalLanguage ?? undefined,
        originCountry: series.originCountry ?? undefined,
        persianTitle: series.persianTitle ?? undefined,
        overviewFa: series.overviewFa ?? undefined,
        genres: { set: genres },
        networks: { set: networks },
        seasons: {
          deleteMany: {},
          ...seasonsCreate,
        },
      },
    });

    return record;
  }

  private getImportLimit(): number {
    const configured = Number(
      this.configService.get<string>('TMDB_IMPORT_LIMIT') ??
        DEFAULT_IMPORT_LIMIT,
    );

    if (!Number.isFinite(configured) || configured <= 0) {
      return DEFAULT_IMPORT_LIMIT;
    }

    return Math.min(Math.floor(configured), MAX_IMPORT_LIMIT);
  }

  private getRatingImportLimit(): number {
    const configured = Number(
      this.configService.get<string>('TMDB_RATING_IMPORT_LIMIT') ??
        DEFAULT_RATING_IMPORT_LIMIT,
    );

    if (!Number.isFinite(configured) || configured <= 0) {
      return DEFAULT_RATING_IMPORT_LIMIT;
    }

    return Math.min(Math.floor(configured), MAX_RATING_IMPORT_LIMIT);
  }
}
