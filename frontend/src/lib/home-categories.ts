import type { SeriesListParams } from './series-api';

export interface BrowseCategory {
  key: string;
  title: string;
  description: string;
  params: SeriesListParams;
  /**
   * Home-rail-only params when they differ from the More page.
   * Recently Ended: the rail shows only series rated above 7,
   * while More (/browse?category=recently-ended) lists everything.
   */
  homeParams?: SeriesListParams;
  showOnHome: boolean;
  ratingChips?: readonly number[];
}

export const BROWSE_CATEGORIES: BrowseCategory[] = [
  {
    key: 'popular',
    title: 'Most Popular',
    description: 'The most voted finished series across the catalogue.',
    params: { sort: 'popular' },
    showOnHome: true,
  },
  {
    key: 'top-rated',
    title: 'Top Rated',
    description: 'The highest-rated finished series with at least 500 votes.',
    params: { sort: 'rating', minVotes: 500 },
    showOnHome: true,
  },
  {
    key: 'anime',
    title: 'Anime',
    description:
      'Japanese animation only — the highest-rated finished anime with at least 500 votes.',
    params: { genre: 'anime', sort: 'rating', minVotes: 500 },
    showOnHome: true,
  },
  {
    key: 'rating-8',
    title: 'Rating 8+',
    description: 'Finished series rated highly by the TMDB community.',
    params: { sort: 'rating', minRating: 8 },
    showOnHome: true,
    ratingChips: [7.5, 8, 9],
  },
  {
    key: 'miniseries',
    title: 'Best Miniseries',
    description: 'The highest-rated finished miniseries.',
    params: { sort: 'rating', type: 'MINISERIES' },
    showOnHome: false,
  },
  {
    key: 'recently-ended',
    title: 'Recently Ended',
    description:
      'Most recently finished first, whatever the rating. The home rail shows only series rated above 7.',
    params: { sort: 'newest' },
    homeParams: { sort: 'newest', aboveRating: 7 },
    showOnHome: true,
  },
  {
    key: 'hidden-gems',
    title: 'Hidden Gems',
    description:
      'Highly rated series with fewer than 500 votes — worth discovering.',
    params: { sort: 'rating', minRating: 7.5, maxVotes: 499 },
    showOnHome: true,
  },
  {
    key: 'british',
    title: 'British Series',
    description: 'Finished British series, highest-rated first.',
    params: { region: 'british', sort: 'rating', minVotes: 500 },
    showOnHome: true,
  },
  {
    key: 'european',
    title: 'European Series',
    description: 'Finished series from across Europe, highest-rated first.',
    params: { region: 'european', sort: 'rating', minVotes: 500 },
    showOnHome: true,
  },
  {
    key: 'korean',
    title: 'Korean Series',
    description: 'Finished Korean series, highest-rated first.',
    params: { region: 'korean', sort: 'rating', minVotes: 500 },
    showOnHome: true,
  },
  {
    key: 'japanese',
    title: 'Japanese Series',
    description:
      'Finished Japanese live-action series (no anime — anime has its own section), highest-rated first.',
    params: { region: 'japanese', sort: 'rating', minVotes: 100 },
    showOnHome: true,
  },
  {
    key: 'turkish',
    title: 'Turkish Series',
    description: 'Finished Turkish series, highest-rated first.',
    params: { region: 'turkish', sort: 'rating', minVotes: 500 },
    showOnHome: true,
  },
];

export function getBrowseCategory(key: string | null): BrowseCategory {
  return (
    BROWSE_CATEGORIES.find((category) => category.key === key) ??
    BROWSE_CATEGORIES[0]
  );
}
