import { apiFetch } from './api-client';
import type { PaginatedWatchlistResponse } from './series-detail-data';

export function fetchWatchlist(
  page = 1,
  limit = 50,
): Promise<PaginatedWatchlistResponse> {
  return apiFetch<PaginatedWatchlistResponse>(
    `/watchlist?page=${page}&limit=${limit}`,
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
