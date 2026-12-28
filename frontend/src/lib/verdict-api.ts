import { apiFetch } from './api-client';

export interface MyVerdictResponse {
  score: number | null;
}

export interface VerdictStatsResponse {
  /** Blended worth-watching score; null = no rating data at all. */
  score: number | null;
  externalScore: number | null;
  sources: Array<'imdb' | 'tmdb'>;
  imdbRating: number | null;
  imdbVotes: number | null;
  tmdbRating: number;
  tmdbVotes: number;
  /** Site votes alone. */
  average: number | null;
  count: number;
}

export function fetchMyVerdict(tmdbId: number): Promise<MyVerdictResponse> {
  return apiFetch<MyVerdictResponse>(`/series/${tmdbId}/verdict`);
}

function nullableNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function fetchVerdictStats(
  tmdbId: number,
): Promise<VerdictStatsResponse> {
  return apiFetch<VerdictStatsResponse>(`/series/${tmdbId}/verdicts`).then(
    (stats) => ({
      ...stats,
      // Older API payloads may omit these; never let undefined reach
      // a toFixed/spectrum renderer.
      score: nullableNumber(stats.score),
      externalScore: nullableNumber(stats.externalScore),
      average: nullableNumber(stats.average),
      imdbRating: nullableNumber(stats.imdbRating),
      imdbVotes: nullableNumber(stats.imdbVotes),
      sources: Array.isArray(stats.sources) ? stats.sources : [],
    }),
  );
}

export function putVerdict(
  tmdbId: number,
  score: number,
): Promise<{ score: number }> {
  return apiFetch<{ score: number }>(`/series/${tmdbId}/verdict`, {
    method: 'PUT',
    body: JSON.stringify({ score }),
  });
}

export function deleteVerdict(tmdbId: number): Promise<{ success: true }> {
  return apiFetch<{ success: true }>(`/series/${tmdbId}/verdict`, {
    method: 'DELETE',
  });
}
