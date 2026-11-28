import type { OmdbTiebreaker } from './omdb.types';
import type { TvmazeVerificationData } from './tvmaze.types';

export type VerificationField =
  'tvmaze' | 'status' | 'seasonCount' | 'episodeCount' | 'firstAirYear';

export interface VerificationIssue {
  field: VerificationField;
  tmdbValue: string;
  tvmazeValue: string;
}

export type VerificationResult =
  | { ok: true }
  | {
      ok: false;
      issues: VerificationIssue[];
      tvmaze: TvmazeVerificationData | null;
      omdb: OmdbTiebreaker;
    };
