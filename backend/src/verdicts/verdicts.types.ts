import type { WorthScoreSource } from '../worth-score/worth-score';

export interface MyVerdictResponse {
  score: number | null;
}

export interface SaveVerdictResponse {
  score: number;
}

/**
 * Worth-watching score breakdown for the detail page. `score` is the
 * displayed blended score (external IMDb/TMDB + site votes); it is
 * null only when there is no rating data at all. `average`/`count`
 * are the site votes alone (average now shown from the first vote —
 * it is labelled with its count, and the blended score is what the
 * ring displays, so a single vote can no longer fake a 10.0).
 */
export interface VerdictStatsResponse {
  score: number | null;
  externalScore: number | null;
  sources: WorthScoreSource[];
  imdbRating: number | null;
  imdbVotes: number | null;
  tmdbRating: number;
  tmdbVotes: number;
  average: number | null;
  count: number;
}
