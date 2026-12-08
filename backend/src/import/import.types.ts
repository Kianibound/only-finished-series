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

export interface ImportDiscoveredOptions {
  onProgress?: (event: ImportProgressEvent) => void;
  /**
   * Quiet mode (weekly check): the pretty terminal output replaces the
   * per-item Nest logs, so info/warn logs inside the pipeline are
   * suppressed. Errors are always logged.
   */
  quiet?: boolean;
}

export interface WeeklyCheckOptions {
  sinceDays?: number;
  dryRun?: boolean;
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
  /** Dry-run only: the candidates that would be checked, in order. */
  wouldCheck?: ImportedSeriesEntry[];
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
