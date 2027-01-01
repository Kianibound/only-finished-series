import { apiFetch } from './api-client';
import { normalizeSeriesSummary, type SeriesSummary } from './series-api';

export interface WatchedListItem {
  tmdbId: number;
  fresh: boolean | null;
}

export interface WatchedListResponse {
  items: WatchedListItem[];
  total: number;
}

export interface WatchedSeriesItem extends SeriesSummary {
  fresh: boolean | null;
}

export interface PaginatedWatchedSeriesResponse {
  items: WatchedSeriesItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface WatchedStatsResponse {
  watchedCount: number;
  totalMinutes: number;
}

export function fetchWatched(): Promise<WatchedListResponse> {
  return apiFetch<WatchedListResponse>('/watched');
}

export function fetchWatchedSeries(
  page = 1,
  limit = 20,
): Promise<PaginatedWatchedSeriesResponse> {
  return apiFetch<PaginatedWatchedSeriesResponse>(
    `/watched/series?page=${page}&limit=${limit}`,
  ).then((response) => ({
    ...response,
    items: response.items.map(normalizeSeriesSummary),
  }));
}

export function fetchWatchedStats(): Promise<WatchedStatsResponse> {
  return apiFetch<WatchedStatsResponse>('/watched/stats');
}

export function markWatched(
  tmdbId: number,
  fresh = true,
  watchedAt?: string | null,
): Promise<{ tmdbId: number }> {
  return apiFetch<{ tmdbId: number }>(`/watched/${tmdbId}`, {
    method: 'POST',
    // watchedAt: ISO timestamp for "Just watched", null for
    // "Watched before" (no date is asked or stored then).
    body: JSON.stringify({
      fresh,
      watchedAt:
        watchedAt === undefined
          ? fresh
            ? new Date().toISOString()
            : null
          : watchedAt,
    }),
  });
}

export function setWatchedFresh(
  tmdbId: number,
  fresh: boolean,
): Promise<{ success: true }> {
  return apiFetch<{ success: true }>(`/watched/${tmdbId}`, {
    method: 'PATCH',
    // Only `fresh`: the backend derives watchedAt from it (now for
    // just-watched, null for watched-before). Sending watchedAt here
    // used to 400 on the strict ValidationPipe (field not in the
    // PATCH DTO), so "Watched before" silently did nothing.
    body: JSON.stringify({ fresh }),
  });
}

export function unmarkWatched(tmdbId: number): Promise<{ success: true }> {
  return apiFetch<{ success: true }>(`/watched/${tmdbId}`, {
    method: 'DELETE',
  });
}
