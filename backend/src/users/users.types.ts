export interface UserProfile {
  id: number;
  email: string;
  name: string | null;
  createdAt: Date;
}

export type ContributionTier = 'Bronze' | 'Silver' | 'Gold' | 'Platinum';

export type ContributionFamilyKey =
  'comments' | 'scores' | 'puzzles' | 'shares';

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
