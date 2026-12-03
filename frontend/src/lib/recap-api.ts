import { apiFetch } from './api-client';
import type { ShareNetwork } from './share';

export type RecapPeriodType = 'MONTHLY' | 'YEARLY';

export interface RecapPeriodDescriptor {
  periodType: RecapPeriodType;
  periodKey: string;
  label: string;
}

export interface RecapGenreStat {
  name: string;
  slug: string;
  minutes: number;
  count: number;
}

export interface RecapLongestSeries {
  tmdbId: number;
  title: string;
  minutes: number;
  episodeCount: number;
}

export interface RecapStats {
  seriesCount: number;
  totalMinutes: number;
  favouriteGenre: RecapGenreStat | null;
  topNetwork: RecapGenreStat | null;
  longestSeries: RecapLongestSeries | null;
}

export interface RecapResponse {
  periodType: RecapPeriodType;
  periodKey: string;
  label: string;
  empty: boolean;
  stats: RecapStats | null;
  builtAt: string | null;
}

export interface RecapPeriodsResponse {
  periods: RecapPeriodDescriptor[];
}

export function fetchRecapPeriods(): Promise<RecapPeriodsResponse> {
  return apiFetch<RecapPeriodsResponse>('/users/me/recaps');
}

export function fetchRecap(period: string): Promise<RecapResponse> {
  return apiFetch<RecapResponse>(
    `/users/me/recaps/${encodeURIComponent(period)}`,
  );
}

export function recordRecapShare(
  period: string,
  network: ShareNetwork,
): Promise<{ recorded: boolean }> {
  return apiFetch<{ recorded: boolean }>(
    `/users/me/recaps/${encodeURIComponent(period)}/share`,
    {
      method: 'POST',
      body: JSON.stringify({ network }),
    },
  );
}
