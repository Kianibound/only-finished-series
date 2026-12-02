import type { OmdbTiebreaker } from './omdb.types';
import type { TvmazeVerificationData } from './tvmaze.types';

export type VerificationField =
  'tvmaze' | 'status' | 'seasonCount' | 'episodeCount' | 'firstAirYear';

export interface VerificationIssue {
  field: VerificationField;
  tmdbValue: string;
  tvmazeValue: string;
}

export type VerificationMatchType = 'exact-id' | 'title-only' | 'none';

export type EndedVerdict = 'confirmed-finished' | 'running' | 'unknown';

export interface DataWarning {
  field: 'seasonCount' | 'episodeCount' | 'firstAirYear';
  tmdbValue: string;
  tvmazeValue: string;
}

export interface VerificationAssessment {
  endedVerdict: EndedVerdict;
  matchType: VerificationMatchType;
  tvmaze: TvmazeVerificationData | null;
  warnings: DataWarning[];
  sources: Array<'tmdb' | 'tvmaze' | 'imdb'>;
}

export type VerificationResult =
  | {
      ok: true;
      assessment: VerificationAssessment;
    }
  | {
      ok: false;
      issues: VerificationIssue[];
      tvmaze: TvmazeVerificationData | null;
      omdb: OmdbTiebreaker;
      assessment: VerificationAssessment;
    };
