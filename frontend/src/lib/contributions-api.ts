import { apiFetch } from './api-client';

export type ContributionFamilyKey =
  'comments' | 'scores' | 'puzzles' | 'shares';

export type ContributionTier = 'Bronze' | 'Silver' | 'Gold' | 'Platinum';

export interface ContributionFamily {
  key: ContributionFamilyKey;
  count: number;
  tier: ContributionTier | null;
  nextAt: number | null;
  remaining: number | null;
}

export interface ContributionsResponse {
  families: ContributionFamily[];
}

export function fetchContributions(): Promise<ContributionsResponse> {
  return apiFetch<ContributionsResponse>('/users/me/contributions');
}
