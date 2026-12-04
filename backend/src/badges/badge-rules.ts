export type BadgeFamily =
  'milestone' | 'comments' | 'scores' | 'puzzles' | 'shares';

export type BadgeTier = 'bronze' | 'silver' | 'gold' | 'platinum';

export type BadgeMetric =
  | 'watchedCount'
  | 'watchedHours'
  | 'genreCount'
  | 'anime'
  | 'miniseries'
  | 'nineties'
  | 'comments'
  | 'watchlist'
  | 'scores'
  | 'puzzles'
  | 'shares';

export interface BadgeContext {
  watchedCount: number;
  watchedHours: number;
  genreCount: number;
  anime: boolean;
  miniseries: boolean;
  nineties: boolean;
  comments: number;
  watchlist: number;
  scores: number;
  puzzles: number;
  shares: number;
}

export interface BadgeDefinition {
  key: string;
  family: BadgeFamily;
  title: string;
  rule: string;
  requirement: number;
  tier: BadgeTier;
  unit: string | null;
  metric: BadgeMetric;
}

export interface UserBadgeItem extends BadgeDefinition {
  earnedAt: string | null;
  progress: number;
}

export const MILESTONE_BADGES: BadgeDefinition[] = [
  {
    key: 'first-ending',
    family: 'milestone',
    title: 'First Ending',
    rule: 'Watch your first series.',
    requirement: 1,
    tier: 'bronze',
    unit: 'series',
    metric: 'watchedCount',
  },
  {
    key: 'watched-10',
    family: 'milestone',
    title: '10 Series Club',
    rule: 'Watch 10 series.',
    requirement: 10,
    tier: 'bronze',
    unit: 'series',
    metric: 'watchedCount',
  },
  {
    key: 'watched-25',
    family: 'milestone',
    title: '25 Series Club',
    rule: 'Watch 25 series.',
    requirement: 25,
    tier: 'silver',
    unit: 'series',
    metric: 'watchedCount',
  },
  {
    key: 'watched-50',
    family: 'milestone',
    title: '50 Series Club',
    rule: 'Watch 50 series.',
    requirement: 50,
    tier: 'silver',
    unit: 'series',
    metric: 'watchedCount',
  },
  {
    key: 'watched-100',
    family: 'milestone',
    title: '100 Series Club',
    rule: 'Watch 100 series.',
    requirement: 100,
    tier: 'gold',
    unit: 'series',
    metric: 'watchedCount',
  },
  {
    key: 'watched-250',
    family: 'milestone',
    title: '250 Series Club',
    rule: 'Watch 250 series.',
    requirement: 250,
    tier: 'gold',
    unit: 'series',
    metric: 'watchedCount',
  },
  {
    key: 'hours-10',
    family: 'milestone',
    title: '10 Hours',
    rule: 'Watch ≈ 10 hours.',
    requirement: 10,
    tier: 'bronze',
    unit: 'hours',
    metric: 'watchedHours',
  },
  {
    key: 'hours-100',
    family: 'milestone',
    title: '100 Hours',
    rule: 'Watch ≈ 100 hours.',
    requirement: 100,
    tier: 'silver',
    unit: 'hours',
    metric: 'watchedHours',
  },
  {
    key: 'hours-500',
    family: 'milestone',
    title: '500 Hours',
    rule: 'Watch ≈ 500 hours.',
    requirement: 500,
    tier: 'gold',
    unit: 'hours',
    metric: 'watchedHours',
  },
  {
    key: 'first-anime',
    family: 'milestone',
    title: 'First Anime',
    rule: 'Watch a Japanese (anime) series.',
    requirement: 1,
    tier: 'bronze',
    unit: null,
    metric: 'anime',
  },
  {
    key: 'first-miniseries',
    family: 'milestone',
    title: 'Miniseries Master',
    rule: 'Watch a miniseries.',
    requirement: 1,
    tier: 'bronze',
    unit: null,
    metric: 'miniseries',
  },
  {
    key: 'first-90s',
    family: 'milestone',
    title: 'Back to the 90s',
    rule: 'Watch a series from the 1990s.',
    requirement: 1,
    tier: 'bronze',
    unit: null,
    metric: 'nineties',
  },
  {
    key: 'first-comment',
    family: 'milestone',
    title: 'First Words',
    rule: 'Leave your first comment.',
    requirement: 1,
    tier: 'bronze',
    unit: null,
    metric: 'comments',
  },
  {
    key: 'first-watchlist',
    family: 'milestone',
    title: 'First Save',
    rule: 'Add your first series to your watchlist.',
    requirement: 1,
    tier: 'bronze',
    unit: null,
    metric: 'watchlist',
  },
  {
    key: 'genre-5',
    family: 'milestone',
    title: 'Genre Explorer',
    rule: 'Watch series from 5 different genres.',
    requirement: 5,
    tier: 'silver',
    unit: 'genres',
    metric: 'genreCount',
  },
];

const CONTRIBUTOR_TIER_RULES: Array<{
  family: 'comments' | 'scores' | 'puzzles' | 'shares';
  label: string;
  unit: string;
  metric: BadgeMetric;
  tiers: Array<[BadgeTier, number]>;
}> = [
  {
    family: 'comments',
    label: 'Commentator',
    unit: 'comments',
    metric: 'comments',
    tiers: [
      ['bronze', 1],
      ['silver', 10],
      ['gold', 50],
      ['platinum', 200],
    ],
  },
  {
    family: 'scores',
    label: 'Ending Critic',
    unit: 'scores',
    metric: 'scores',
    tiers: [
      ['bronze', 1],
      ['silver', 10],
      ['gold', 50],
      ['platinum', 200],
    ],
  },
  {
    family: 'puzzles',
    label: 'Puzzle Regular',
    unit: 'puzzles',
    metric: 'puzzles',
    tiers: [
      ['bronze', 1],
      ['silver', 10],
      ['gold', 25],
      ['platinum', 50],
    ],
  },
  {
    family: 'shares',
    label: 'Sharer',
    unit: 'shares',
    metric: 'shares',
    tiers: [
      ['bronze', 1],
      ['silver', 10],
      ['gold', 25],
      ['platinum', 50],
    ],
  },
];

export const CONTRIBUTOR_BADGES: BadgeDefinition[] =
  CONTRIBUTOR_TIER_RULES.flatMap((family) =>
    family.tiers.map(([tier, requirement]) => ({
      key: `${family.family}-${tier}`,
      family: family.family,
      title: family.label,
      rule: `Reach ${requirement} ${family.unit}.`,
      requirement,
      tier,
      unit: family.unit,
      metric: family.metric,
    })),
  );

export const ALL_BADGES: BadgeDefinition[] = [
  ...MILESTONE_BADGES,
  ...CONTRIBUTOR_BADGES,
];

export function badgeProgress(
  definition: BadgeDefinition,
  context: BadgeContext,
): number {
  const value = context[definition.metric];

  return typeof value === 'boolean' ? (value ? 1 : 0) : value;
}

export function badgeEarned(
  definition: BadgeDefinition,
  context: BadgeContext,
): boolean {
  return badgeProgress(definition, context) >= definition.requirement;
}
