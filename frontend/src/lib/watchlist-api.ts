import { apiFetch } from './api-client';
import type { PaginatedWatchlistResponse } from './series-detail-data';

export type WatchlistSort = 'recent' | 'rating' | 'rating-asc';

export function fetchWatchlist(
  page = 1,
  limit = 50,
  sort: WatchlistSort = 'recent',
): Promise<PaginatedWatchlistResponse> {
  return apiFetch<PaginatedWatchlistResponse>(
    `/watchlist?page=${page}&limit=${limit}&sort=${sort}`,
  );
}

export function addToWatchlist(tmdbId: number): Promise<{ seriesId: number }> {
  return apiFetch<{ seriesId: number }>('/watchlist', {
    method: 'POST',
    body: JSON.stringify({ seriesId: tmdbId }),
  });
}

export function removeFromWatchlist(
  tmdbId: number,
): Promise<{ success: true }> {
  return apiFetch<{ success: true }>(`/watchlist/${tmdbId}`, {
    method: 'DELETE',
  });
}
