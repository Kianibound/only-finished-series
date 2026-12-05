export interface UserProfile {
  id: number;
  email: string;
  name: string | null;
  role: 'USER' | 'ADMIN';
  createdAt: Date;
}

export interface UserAvatar {
  source: string;
  starter: string | null;
  providerUrl: string | null;
  version: string;
}

export interface UserProfileWithAvatar extends UserProfile {
  avatar: UserAvatar;
  adminPanelPath?: string;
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
