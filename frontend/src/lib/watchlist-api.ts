import { apiFetch } from './api-client';
import type { PaginatedWatchlistResponse } from './series-detail-data';
import { normalizeSeriesSummary } from './series-api';

export type WatchlistSort =
  'recent' | 'popular' | 'rating' | 'rating-asc' | 'newest' | 'oldest';

export interface WatchlistListParams {
  page?: number;
  limit?: number;
  sort?: WatchlistSort;
  genre?: string;
  network?: string;
  type?: string;
  year?: string;
  minRating?: string;
}

export function fetchWatchlist(
  params: WatchlistListParams = {},
): Promise<PaginatedWatchlistResponse> {
  const query = new URLSearchParams();
  query.set('page', String(params.page ?? 1));
  query.set('limit', String(params.limit ?? 50));

  if (params.sort) {
    query.set('sort', params.sort);
  }

  if (params.genre) {
    query.set('genre', params.genre);
  }

  if (params.network) {
    query.set('network', params.network);
  }

  if (params.type) {
    query.set('type', params.type);
  }

  if (params.year) {
    query.set('year', params.year);
  }

  if (params.minRating) {
    query.set('minRating', params.minRating);
  }

  return apiFetch<PaginatedWatchlistResponse>(
    `/watchlist?${query.toString()}`,
  ).then((response) => ({
    ...response,
    items: response.items.map(normalizeSeriesSummary),
  }));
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
