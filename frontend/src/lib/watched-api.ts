import { apiFetch } from './api-client';

export interface WatchedListItem {
  tmdbId: number;
  fresh: boolean | null;
}

export interface WatchedListResponse {
  items: WatchedListItem[];
  total: number;
}

export interface WatchedStatsResponse {
  watchedCount: number;
  totalMinutes: number;
}

export function fetchWatched(): Promise<WatchedListResponse> {
  return apiFetch<WatchedListResponse>('/watched');
}

export function fetchWatchedStats(): Promise<WatchedStatsResponse> {
  return apiFetch<WatchedStatsResponse>('/watched/stats');
}

export function markWatched(
  tmdbId: number,
  fresh = true,
): Promise<{ tmdbId: number }> {
  return apiFetch<{ tmdbId: number }>(`/watched/${tmdbId}`, {
    method: 'POST',
    body: JSON.stringify({ fresh }),
  });
}

export function setWatchedFresh(
  tmdbId: number,
  fresh: boolean,
): Promise<{ success: true }> {
  return apiFetch<{ success: true }>(`/watched/${tmdbId}`, {
    method: 'PATCH',
    body: JSON.stringify({ fresh }),
  });
}

export function unmarkWatched(tmdbId: number): Promise<{ success: true }> {
  return apiFetch<{ success: true }>(`/watched/${tmdbId}`, {
    method: 'DELETE',
  });
}
