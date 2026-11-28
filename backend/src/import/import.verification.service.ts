import { Injectable, Logger } from '@nestjs/common';
import type { SeriesImportData } from './import.types';
import { ImportReviewService } from './import-review.service';
import { OmdbClient } from './omdb.client';
import { TvmazeClient } from './tvmaze.client';
import type { TvmazeVerificationData } from './tvmaze.types';
import type {
  VerificationIssue,
  VerificationResult,
} from './verification.types';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function normalizeStatus(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function compare(
  series: SeriesImportData,
  tvmaze: TvmazeVerificationData | null,
  lookupError: string | null,
): VerificationIssue[] {
  if (!tvmaze) {
    return [
      {
        field: 'tvmaze',
        tmdbValue: 'found',
        tvmazeValue: lookupError ?? 'not found',
      },
    ];
  }

  const issues: VerificationIssue[] = [];

  if (normalizeStatus(series.status) !== normalizeStatus(tvmaze.status)) {
    issues.push({
      field: 'status',
      tmdbValue: series.status,
      tvmazeValue: tvmaze.status,
    });
  }

  if (tvmaze.seasonCount !== series.seasonCount) {
    issues.push({
      field: 'seasonCount',
      tmdbValue: String(series.seasonCount),
      tvmazeValue: String(tvmaze.seasonCount),
    });
  }

  if (tvmaze.episodeCount !== series.episodeCount) {
    issues.push({
      field: 'episodeCount',
      tmdbValue: String(series.episodeCount),
      tvmazeValue: String(tvmaze.episodeCount),
    });
  }

  if (tvmaze.firstAirYear !== series.firstAirYear) {
    issues.push({
      field: 'firstAirYear',
      tmdbValue: String(series.firstAirYear),
      tvmazeValue: String(tvmaze.firstAirYear),
    });
  }

  return issues;
}

@Injectable()
export class ImportVerificationService {
  private readonly logger = new Logger(ImportVerificationService.name);

  constructor(
    private readonly tvmazeClient: TvmazeClient,
    private readonly omdbClient: OmdbClient,
    private readonly reviewService: ImportReviewService,
  ) {}

  async verify(series: SeriesImportData): Promise<VerificationResult> {
    let tvmaze: TvmazeVerificationData | null = null;
    let lookupError: string | null = null;

    try {
      tvmaze = await this.tvmazeClient.lookupByTitle(
        series.title,
        series.firstAirYear,
      );
    } catch (error) {
      lookupError = getErrorMessage(error);
      this.logger.warn(
        `TVmaze lookup failed for "${series.title}" (TMDB ${series.tmdbId}): ${lookupError}`,
      );
    }

    const issues = compare(series, tvmaze, lookupError);

    if (issues.length === 0) {
      return { ok: true };
    }

    const omdb = await this.omdbClient.lookup(series.title);
    const added = await this.reviewService.record({
      series,
      tvmaze,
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

    return { ok: false, issues, tvmaze, omdb };
  }
}
