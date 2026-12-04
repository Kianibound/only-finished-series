import { apiFetch } from './api-client';

export interface ActivitySeries {
  tmdbId: number;
  title: string;
  originalTitle: string;
}

export interface ActivityDay {
  date: string;
  count: number;
  series: ActivitySeries[];
}

export interface ActivityResponse {
  days: ActivityDay[];
  total: number;
  startDate: string;
  endDate: string;
}

export function fetchActivity(): Promise<ActivityResponse> {
  return apiFetch<ActivityResponse>('/watched/activity');
}
