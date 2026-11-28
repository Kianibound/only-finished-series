import { apiFetch } from './api-client';
import type { PaginatedWatchlistResponse } from './series-detail-data';

const WATCHLIST_LIMIT = 50;

export function fetchWatchlist(): Promise<PaginatedWatchlistResponse> {
  return apiFetch<PaginatedWatchlistResponse>(
    `/watchlist?limit=${WATCHLIST_LIMIT}`,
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
