import { apiFetch } from './api-client';
import type { GenreDetail, SeriesSummary } from './series-api';

export type DailyPickSeries = SeriesSummary & {
  episodeRuntime: number | null;
  genres: GenreDetail[];
};

export type DailyPickReason =
  'empty-watchlist' | 'no-match' | 'no-other-match' | 'already-rerolled';

export interface DailyPickResponse {
  dayKey: string;
  series: DailyPickSeries | null;
  previousSeries: DailyPickSeries | null;
  rerolled: boolean;
  accepted: boolean;
  reason: DailyPickReason | null;
}

export interface DailyPickFilters {
  type?: 'SERIES' | 'MINISERIES';
  genre?: string;
}

export function fetchDailyPick(): Promise<DailyPickResponse> {
  return apiFetch<DailyPickResponse>('/users/me/daily-pick');
}

export function drawDailyPick(
  filters: DailyPickFilters = {},
): Promise<DailyPickResponse> {
  return apiFetch<DailyPickResponse>('/users/me/daily-pick', {
    method: 'POST',
    body: JSON.stringify(filters),
  });
}

export function rerollDailyPick(
  filters: DailyPickFilters = {},
): Promise<DailyPickResponse> {
  return apiFetch<DailyPickResponse>('/users/me/daily-pick/reroll', {
    method: 'POST',
    body: JSON.stringify(filters),
  });
}

export function acceptDailyPick(): Promise<DailyPickResponse> {
  return apiFetch<DailyPickResponse>('/users/me/daily-pick/accept', {
    method: 'POST',
  });
}
