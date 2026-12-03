import { apiFetch } from './api-client';

export interface WatchedListResponse {
  items: number[];
  total: number;
}

export function fetchWatched(): Promise<WatchedListResponse> {
  return apiFetch<WatchedListResponse>('/watched');
}

export function markWatched(tmdbId: number): Promise<{ tmdbId: number }> {
  return apiFetch<{ tmdbId: number }>(`/watched/${tmdbId}`, {
    method: 'POST',
  });
}

export function unmarkWatched(tmdbId: number): Promise<{ success: true }> {
  return apiFetch<{ success: true }>(`/watched/${tmdbId}`, {
    method: 'DELETE',
  });
}
