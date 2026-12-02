import type { SeriesListParams } from './series-api';

export interface BrowseCategory {
  key: string;
  title: string;
  description: string;
  params: SeriesListParams;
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
    description: 'Finished series with the most recent first-air years.',
    params: { sort: 'newest' },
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
];

export function getBrowseCategory(key: string | null): BrowseCategory {
  return (
    BROWSE_CATEGORIES.find((category) => category.key === key) ??
    BROWSE_CATEGORIES[0]
  );
}
