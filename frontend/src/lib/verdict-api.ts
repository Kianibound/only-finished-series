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

export function fetchVerdictStats(
  tmdbId: number,
): Promise<VerdictStatsResponse> {
  return apiFetch<VerdictStatsResponse>(`/series/${tmdbId}/verdicts`);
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
