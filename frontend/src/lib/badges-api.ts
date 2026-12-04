import { apiFetch } from './api-client';

export type BadgeTier = 'bronze' | 'silver' | 'gold' | 'platinum';

export type BadgeFamily =
  'milestone' | 'comments' | 'scores' | 'puzzles' | 'shares';

export interface BadgeItem {
  key: string;
  family: BadgeFamily;
  title: string;
  rule: string;
  requirement: number;
  tier: BadgeTier;
  unit: string | null;
  metric: string;
  earnedAt: string | null;
  progress: number;
}

export interface BadgesResponse {
  badges: BadgeItem[];
}

export function fetchBadges(): Promise<BadgesResponse> {
  return apiFetch<BadgesResponse>('/users/me/badges');
}
