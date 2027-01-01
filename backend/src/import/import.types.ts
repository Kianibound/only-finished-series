import type { CreditRole, SeriesType } from '../generated/prisma/client';

export interface ImportGenre {
  tmdbId: number;
  name: string;
  slug: string;
}

export interface ImportNetwork {
  tmdbId: number;
  name: string;
  slug: string;
  logoPath: string | null;
}

export interface ImportCredit {
  personTmdbId: number;
  name: string;
  role: CreditRole;
  character: string | null;
  order: number | null;
  profilePath: string | null;
}

export interface ImportSeason {
  seasonNumber: number;
  episodeCount: number;
  airDate: Date | null;
  posterPath: string | null;
}

export interface ImportTrailer {
  site: string;
  key: string;
  type: string;
}

export interface SeriesExternalIds {
  imdbId: string | null;
  tvdbId: string | null;
}

export interface SeriesImportData {
  tmdbId: number;
  title: string;
  originalTitle: string;
  originalLanguage: string | null;
  originCountry: string | null;
  externalIds?: SeriesExternalIds;
  persianTitle: null;
  overview: string;
  overviewFa: null;
  type: SeriesType;
  status: 'ENDED' | 'CANCELED';
  firstAirYear: number | null;
  lastAirYear: number | null;
  seasonCount: number;
  episodeCount: number;
  episodeRuntime: number | null;
  voteAverage: number;
  voteCount: number;
  posterPath: string | null;
  backdropPath: string | null;
  genres: ImportGenre[];
  networks: ImportNetwork[];
  seasons: ImportSeason[];
  credits: ImportCredit[];
  trailer: ImportTrailer | null;
}

export type MappingSkipReason =
  'unsupported_type' | 'not_ended' | 'missing_title';

export type SeriesMappingResult =
  | { ok: true; data: SeriesImportData }
  | { ok: false; tmdbId: number; reason: MappingSkipReason };

export interface ImportedSeriesEntry {
  tmdbId: number;
  name: string;
}

export interface ImportSummary {
  discovered: number;
  mapped: number;
  imported: number;
  skipped: number;
  failed: number;
  /** Series that were successfully upserted, in import order. */
  importedSeries?: ImportedSeriesEntry[];
  /**
   * Stage split of `skipped`, counted directly in importDetails:
   * mappingSkipped = failed mapping (not finished yet / missing info),
   * reviewListed = passed mapping but failed verification (written to the
   * review list). `skipped` stays the total of both.
   */
  mappingSkipped?: number;
  reviewListed?: number;
  /** Discovered ids already in the DB, skipped before any detail fetch. */
  alreadyKnown?: number;
  /** Ids whose detail fetch failed (queued in the checkpoint). */
  failedIds?: number[];
  /** Ids queued for retry after a transient TVmaze lookup failure. */
  retryQueuedIds?: number[];
  /**
   * Ids that exhausted the bounded retry budget this run and were
   * dead-lettered: saved in the checkpoint's dead list so later
   * sweeps skip them instead of re-failing them forever.
   */
  retryDroppedIds?: number[];
  /** Set when the run stopped early (TMDB 403 / exhausted 429). */
  stoppedReason?: string;
  /** Checkpoint file holding the remaining ids, when one was written. */
  checkpointPath?: string;
  /** Ids left in the checkpoint for a later --resume run. */
  checkpointRemaining?: number;
  /** True when the run paused cleanly at the admin's request. */
  paused?: boolean;
  /** Candidates that entered checking this run (after any per-run cap). */
  candidatesThisRun?: number;
  /** New candidates beyond the per-run cap, checkpointed for later runs. */
  deferredRemaining?: number;
}

/** One candidate's final disposition, fired as the pipeline finishes it. */
export interface ImportProgressEvent {
  /** Candidates fully processed so far (1-based). */
  done: number;
  /** Candidates the pipeline is processing in total. */
  total: number;
  name: string;
  outcome: 'imported' | 'review' | 'skipped' | 'failed';
}

/**
 * Coarse phase of an import run, for the admin Import modal stepper.
 * 'idle' is only used by the job layer before any run exists.
 */
export type ImportPhase =
  'idle' | 'finding' | 'checking' | 'adding' | 'done' | 'stopped' | 'paused';

/**
 * Point-in-time progress snapshot for the admin Import modal. Counts are
 * cumulative for the run: `found` everything discovery returned,
 * `alreadyKnown` skipped before any detail fetch, `checked` candidates
 * with a checking disposition so far (verified, review-listed,
 * mapping-skipped, or failed), `totalToCheck` candidates that entered
 * checking, `added` upserted, `review` sent to the review list,
 * `failed` transient/upsert failures, `remaining` not yet checked.
 */
export interface ImportProgressSnapshot {
  phase: ImportPhase;
  found: number;
  alreadyKnown: number;
  checked: number;
  totalToCheck: number;
  added: number;
  review: number;
  failed: number;
  remaining: number;
  /**
   * Detail fetches settled so far (success or failure) out of
   * totalToCheck. Detail fetching for every candidate happens before
   * verification starts, so this is the counter that moves during the
   * first part of checking — without it `checked` sits still for
   * minutes on a large run.
   */
  fetched?: number;
  /** Candidates beyond the per-run cap, saved for later runs. */
  deferred?: number;
  stoppedReason?: string;
}

export type ImportProgressCallback = (snapshot: ImportProgressSnapshot) => void;

export interface ImportDiscoveredOptions {
  /** Checkpoint context label, e.g. 'import:rated'. */
  context?: string;
  /** Candidates were already filtered against the DB (weekly check). */
  knownPreFiltered?: boolean;
  onProgress?: (event: ImportProgressEvent) => void;
  /** Admin-modal snapshot callback (see ImportProgressSnapshot). */
  onSnapshot?: ImportProgressCallback;
  /**
   * Discovery totals known before the pipeline starts (weekly check
   * pre-filters known ids itself), so snapshots report the full
   * found/alreadyKnown instead of only the new candidates.
   */
  progressBase?: { found: number; alreadyKnown: number };
  /**
   * Quiet mode (weekly check): the pretty terminal output replaces the
   * per-item Nest logs, so info/warn logs inside the pipeline are
   * suppressed. Errors are always logged.
   */
  quiet?: boolean;
  /**
   * Cooperative pause (admin Import modal): polled at safe points
   * between batches / series. When it returns true the pipeline stops
   * cleanly and checkpoints every unfinished id for Resume.
   */
  shouldPause?: () => boolean;
  /**
   * Per-run candidate cap (admin jobs). Candidates beyond the cap are
   * checkpointed as deferred instead of being checked this run, so
   * repeated runs work through the backlog. Unset = no cap (CLI).
   */
  maxCandidates?: number;
  /** Ids already deferred by an earlier stage of the same run. */
  deferredIds?: number[];
  /**
   * Override the per-series detail/verify deadlines (tests use a tiny
   * value instead of fake timers around real checkpoint file I/O).
   */
  seriesTimeoutMs?: number;
}

export interface WeeklyCheckOptions {
  sinceDays?: number;
  dryRun?: boolean;
  /** Process the checkpoint's remaining ids instead of discovering. */
  resume?: boolean;
  /**
   * Admin-modal progress callback. When set, the pretty terminal output
   * is suppressed (the run happens inside the API server, not a CLI) and
   * snapshots are reported instead. CLI scripts never set this.
   */
  onProgress?: ImportProgressCallback;
  /** Cooperative pause, polled between discover pages and series. */
  shouldPause?: () => boolean;
  /** Per-run cap on new candidates checked (admin jobs); see above. */
  maxCandidates?: number;
  /**
   * Deeper-search rotation (admin Deeper button): discover the next
   * 180-day finale window going backwards from the saved cursor
   * instead of always re-scanning the last 180 days, so repeated
   * runs eventually cover all of TV history in bounded slices.
   * Ignores sinceDays. See deeperSearchWindow in import.service.
   */
  deeperSlice?: boolean;
}

/**
 * Weekly newly-finished check summary: the ImportSummary counts plus the
 * DB pre-filter outcome. `discovered` is the total found by TMDB discover,
 * `alreadyKnown` how many of those are already in the DB, and
 * `newCandidates` how many went through the import pipeline.
 */
export interface WeeklyCheckSummary extends ImportSummary {
  alreadyKnown: number;
  newCandidates: number;
  /** Finale window this run discovered (YYYY-MM-DD), for honest labels. */
  windowSince?: string;
  windowUntil?: string;
  /** Dry-run only: the candidates that would be checked, in order. */
  wouldCheck?: ImportedSeriesEntry[];
}

export interface GoodRatedOptions {
  /** Print the candidate/coverage estimate; import and write nothing. */
  dryRun?: boolean;
  /** Per-run candidate cap (default 300, max 1000); rest is checkpointed. */
  limit?: number;
  /** Process the checkpoint's remaining ids instead of discovering. */
  resume?: boolean;
  /**
   * Admin-panel progress callback. When set, the pretty terminal
   * output is suppressed (the run happens inside the API server, not
   * a CLI) and snapshots are reported instead. CLI scripts never set
   * this. Same contract as WeeklyCheckOptions.onProgress.
   */
  onProgress?: ImportProgressCallback;
  /** Cooperative pause, polled between discover pages and series. */
  shouldPause?: () => boolean;
}

/**
 * Good-rated sweep summary: `discovered` is every unique Ended+Canceled
 * series TMDB returned at/above the thresholds, `alreadyKnown` how many
 * were already in the DB (skipped before any detail fetch), and
 * `newCandidates` the rest. `candidatesThisRun`/`deferredRemaining`
 * split newCandidates by the per-run cap; deferred ids are checkpointed
 * for --resume, never dropped. Dry-run also fills `wouldCheck` (this
 * run's slice, most-voted first) and `runsNeeded` at the current cap.
 */
export interface GoodRatedSummary extends ImportSummary {
  alreadyKnown: number;
  newCandidates: number;
  endedDiscovered: number;
  canceledDiscovered: number;
  candidatesThisRun: number;
  deferredRemaining: number;
  runsNeeded: number;
  wouldCheck?: Array<{
    tmdbId: number;
    name: string;
    voteAverage: number;
    voteCount: number;
  }>;
}

export interface ReviewSweepOptions {
  dryRun?: boolean;
}

/**
 * Review sweep summary: `total` is every entry in the review file,
 * `candidates` how many were re-checked (status-only + TVmaze-not-found),
 * `checked` how many entered the pipeline (fetch/mapping failures are
 * counted here too, and in `failed`), `imported` how many passed the
 * two-of-three rule and were upserted, and `stillInReview` how many
 * entries remain in the file afterwards.
 */
export interface ReviewSweepSummary {
  total: number;
  candidates: number;
  /** Status-only candidates (both sides finished, counts agree). */
  statusOnlyCandidates: number;
  /** TVmaze-not-found candidates (no TVmaze record, TMDB finished). */
  noMatchCandidates: number;
  /** Lookup-error candidates (transient TVmaze failure when listed). */
  transientCandidates?: number;
  checked: number;
  imported: number;
  failed: number;
  /** Series that were successfully upserted, in import order. */
  importedSeries?: ImportedSeriesEntry[];
  /** Dry-run only: the candidates that would be imported, in order. */
  wouldImport?: ImportedSeriesEntry[];
  /** Entries left in the review file after the sweep. */
  stillInReview: number;
}
