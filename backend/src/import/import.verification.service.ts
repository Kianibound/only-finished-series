import { Injectable, Logger } from '@nestjs/common';
import type { SeriesImportData } from './import.types';
import { ImportReviewService } from './import-review.service';
import { OmdbClient } from './omdb.client';
import { TvmazeClient } from './tvmaze.client';
import type { TvmazeVerificationData } from './tvmaze.types';
import type {
  DataWarning,
  EndedVerdict,
  VerificationAssessment,
  VerificationIssue,
  VerificationMatchType,
  VerificationResult,
} from './verification.types';

const FINISHED_STATUSES = new Set(['ended', 'canceled', 'cancelled']);

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function normalizeStatus(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function buildWarnings(
  series: AssessableSeries,
  tvmaze: TvmazeVerificationData | null,
): DataWarning[] {
  if (!tvmaze) {
    return [];
  }

  const warnings: DataWarning[] = [];

  if (tvmaze.seasonCount !== series.seasonCount) {
    warnings.push({
      field: 'seasonCount',
      tmdbValue: String(series.seasonCount),
      tvmazeValue: String(tvmaze.seasonCount),
    });
  }

  if (tvmaze.episodeCount !== series.episodeCount) {
    warnings.push({
      field: 'episodeCount',
      tmdbValue: String(series.episodeCount),
      tvmazeValue: String(tvmaze.episodeCount),
    });
  }

  if (tvmaze.firstAirYear !== series.firstAirYear) {
    warnings.push({
      field: 'firstAirYear',
      tmdbValue: String(series.firstAirYear ?? 'n/a'),
      tvmazeValue: String(tvmaze.firstAirYear ?? 'n/a'),
    });
  }

  return warnings;
}

/**
 * Verdict rule: a show is confirmed finished when TMDB and TVmaze agree it
 * ended. An exact-ID TVmaze match decides on its own status. A title-only
 * match also confirms — but only when every field agrees: the TMDB status
 * is finished, the TVmaze status is finished, and seasons, episodes and
 * first air year are all equal (no warnings). The same title in both
 * catalogues with identical counts is the same show — any user seeing Ended
 * on both would conclude it finished — so requiring an exact ID for that
 * combination was over-cautious. A title-only match with any disagreement
 * stays unknown: it may be a different show.
 */
function decideVerdict(
  series: AssessableSeries,
  tvmaze: TvmazeVerificationData | null,
  matchType: VerificationMatchType,
  warnings: DataWarning[],
): EndedVerdict {
  if (!tvmaze) {
    return 'unknown';
  }

  if (!FINISHED_STATUSES.has(normalizeStatus(tvmaze.status))) {
    return matchType === 'exact-id' ? 'running' : 'unknown';
  }

  if (matchType === 'exact-id') {
    return 'confirmed-finished';
  }

  if (
    matchType === 'title-only' &&
    FINISHED_STATUSES.has(normalizeStatus(series.status)) &&
    warnings.length === 0
  ) {
    return 'confirmed-finished';
  }

  return 'unknown';
}

/**
 * IMDb end-year tiebreaker: a year present and already in the past confirms
 * the show is finished (TMDB + IMDb vs a TVmaze "Running"/"TBD" verdict).
 */
export function applyImdbTiebreak(
  assessment: VerificationAssessment,
  imdbEndYear: number | null,
  now: Date = new Date(),
): VerificationAssessment {
  if (
    assessment.endedVerdict !== 'running' ||
    imdbEndYear === null ||
    imdbEndYear > now.getFullYear()
  ) {
    return assessment;
  }

  return {
    ...assessment,
    endedVerdict: 'confirmed-finished',
    sources: ['tmdb', 'imdb'],
  };
}

function buildIssues(
  series: AssessableSeries,
  tvmaze: TvmazeVerificationData | null,
  matchType: VerificationMatchType,
  lookupError: string | null,
  warnings: DataWarning[],
): VerificationIssue[] {
  const issues: VerificationIssue[] = [];

  if (!tvmaze) {
    issues.push({
      field: 'tvmaze',
      tmdbValue: 'found',
      tvmazeValue: lookupError ?? 'not found',
    });
  } else if (matchType === 'title-only') {
    issues.push({
      field: 'status',
      tmdbValue: 'title-only match',
      tvmazeValue: tvmaze.status,
    });
  } else if (!FINISHED_STATUSES.has(normalizeStatus(tvmaze.status))) {
    issues.push({
      field: 'status',
      tmdbValue: series.status,
      tvmazeValue: tvmaze.status,
    });
  }

  for (const warning of warnings) {
    issues.push({
      field: warning.field,
      tmdbValue: warning.tmdbValue,
      tvmazeValue: warning.tvmazeValue,
    });
  }

  return issues;
}

export type AssessableSeries = Pick<
  SeriesImportData,
  'tmdbId' | 'title' | 'seasonCount' | 'episodeCount' | 'firstAirYear'
> & {
  status: string;
  externalIds?: { imdbId: string | null; tvdbId: string | null };
};

@Injectable()
export class ImportVerificationService {
  private readonly logger = new Logger(ImportVerificationService.name);

  constructor(
    private readonly tvmazeClient: TvmazeClient,
    private readonly omdbClient: OmdbClient,
    private readonly reviewService: ImportReviewService,
  ) {}

  async assess(series: AssessableSeries): Promise<{
    assessment: VerificationAssessment;
    lookupError: string | null;
  }> {
    let tvmaze: TvmazeVerificationData | null = null;
    let matchType: VerificationMatchType = 'none';
    let lookupError: string | null = null;

    const externalIds = series.externalIds;

    try {
      if (externalIds?.tvdbId || externalIds?.imdbId) {
        tvmaze = await this.tvmazeClient.lookupByExternalId({
          tvdbId: externalIds?.tvdbId ?? null,
          imdbId: externalIds?.imdbId ?? null,
        });
      }

      if (tvmaze) {
        matchType = 'exact-id';
      } else {
        const byTitle = await this.tvmazeClient.lookupByTitle(
          series.title,
          series.firstAirYear,
        );

        if (byTitle) {
          tvmaze = byTitle;
          matchType = 'title-only';
        }
      }
    } catch (error) {
      lookupError = getErrorMessage(error);
      this.logger.warn(
        `TVmaze lookup failed for "${series.title}" (TMDB ${series.tmdbId}): ${lookupError}`,
      );
    }

    const warnings = buildWarnings(series, tvmaze);
    const endedVerdict = decideVerdict(series, tvmaze, matchType, warnings);
    const assessment: VerificationAssessment = {
      endedVerdict,
      matchType,
      tvmaze,
      warnings,
      // TVmaze counts as an agreeing source when it found the show by
      // exact ID, or when a title-only match confirmed it (every field
      // agreeing). A disagreeing title-only match stays TMDB-only.
      sources:
        tvmaze &&
        (matchType === 'exact-id' || endedVerdict === 'confirmed-finished')
          ? ['tmdb', 'tvmaze']
          : ['tmdb'],
    };

    if (assessment.endedVerdict !== 'confirmed-finished' && lookupError) {
      assessment.tvmaze = tvmaze;
    }

    return { assessment, lookupError };
  }

  async verify(series: SeriesImportData): Promise<VerificationResult> {
    const { assessment, lookupError } = await this.assess(series);

    if (assessment.endedVerdict === 'confirmed-finished') {
      if (assessment.warnings.length > 0) {
        this.logger.log(
          `Data warnings for "${series.title}" (TMDB ${series.tmdbId}): ${assessment.warnings
            .map((warning) => warning.field)
            .join(', ')}`,
        );
      }

      return { ok: true, assessment };
    }

    const issues = buildIssues(
      series,
      assessment.tvmaze,
      assessment.matchType,
      lookupError,
      assessment.warnings,
    );

    const omdb = await this.omdbClient.lookup(series.title);
    const added = await this.reviewService.record({
      series,
      tvmaze: assessment.tvmaze,
      issues,
      omdb,
    });

    if (added) {
      this.logger.warn(
        `Review entry added for "${series.title}" (TMDB ${series.tmdbId})`,
      );
    } else {
      this.logger.log(
        `Review entry already exists for "${series.title}" (TMDB ${series.tmdbId})`,
      );
    }

    return {
      ok: false,
      issues,
      tvmaze: assessment.tvmaze,
      omdb,
      assessment,
    };
  }
}
