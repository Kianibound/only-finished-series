import {
  normalizeSeriesSummary,
  type GenreDetail,
  type NetworkDetail,
  type SeasonDetail,
  type SeriesSummary,
} from './series-api';
import {
  normalizeEndingVotes,
  normalizeQualityJourney,
  type EndingVotesSummary,
  type QualityJourney,
} from './ending-votes-api';
import { cacheLife } from 'next/cache';

export type CreditRole = 'CAST' | 'DIRECTOR' | 'WRITER' | 'CREATOR';

export interface CreditDetail {
  name: string;
  character: string | null;
  role: CreditRole;
  profilePath: string | null;
  order: number | null;
}

export interface TrailerDetail {
  site: string;
  key: string;
  name?: string | null;
}

export interface EpisodeRatingDetail {
  seasonNumber: number;
  episodeNumber: number;
  rating: number;
  votes: number;
}

export interface SeriesDetail extends SeriesSummary {
  /** ISO country code of origin; null = not known yet. */
  originCountry: string | null;
  /** ISO language code of the original language; null = unknown. */
  originalLanguage: string | null;
  /** IMDb per-episode ratings for the chart; empty = no data. */
  episodeRatings: EpisodeRatingDetail[];
  genres: GenreDetail[];
  networks: NetworkDetail[];
  seasons: SeasonDetail[];
  credits: CreditDetail[];
  trailer: TrailerDetail | null;
  /** Up to 3 trailers when the API provides them. */
  trailers?: TrailerDetail[] | null;
  /** Ending-vote summary; null = absent in this payload (old cache). */
  endingVotes: EndingVotesSummary | null;
  /** Per-season quality summary; null = no episode-rating data. */
  qualityJourney: QualityJourney | null;
}

export interface CommentAuthor {
  id: number;
  name: string | null;
}

export interface CommentItem {
  id: number;
  body: string;
  isSpoiler: boolean;
  createdAt: string;
  updatedAt: string;
  user: CommentAuthor;
  likes: number;
  dislikes: number;
}

export interface PaginatedCommentsResponse {
  items: CommentItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedWatchlistResponse {
  items: SeriesSummary[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

// Cache Components: each fetcher below is cached via 'use cache' +
// cacheLife('hours') (revalidate 1 hour). Do not disable caching here —
// it would force the route dynamic and defeat the cache.
export async function fetchSeriesDetail(
  tmdbId: number,
): Promise<SeriesDetail | null> {
  'use cache';
  cacheLife('hours');
  const response = await fetch(`${API_URL}/series/${tmdbId}`);

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error('Could not load series');
  }

  const detail = (await response.json()) as SeriesDetail;
  return normalizeSeriesSummary({
    ...detail,
    // Tolerate payloads cached before these fields existed: absent
    // or malformed blocks normalize to null and render nothing.
    originCountry:
      typeof detail.originCountry === 'string' && detail.originCountry.trim()
        ? detail.originCountry.trim()
        : null,
    originalLanguage:
      typeof detail.originalLanguage === 'string' &&
      detail.originalLanguage.trim()
        ? detail.originalLanguage.trim()
        : null,
    endingVotes: normalizeEndingVotes(detail.endingVotes),
    qualityJourney: normalizeQualityJourney(detail.qualityJourney),
    episodeRatings: Array.isArray(detail.episodeRatings)
      ? detail.episodeRatings
      : [],
  });
}

export async function fetchSimilarSeries(
  tmdbId: number,
): Promise<SeriesSummary[]> {
  'use cache';
  cacheLife('hours');
  const response = await fetch(`${API_URL}/series/${tmdbId}/similar`);

  if (!response.ok) {
    return [];
  }

  const items = (await response.json()) as SeriesSummary[];
  return items.map(normalizeSeriesSummary);
}

export async function fetchInitialComments(
  tmdbId: number,
  limit = 20,
): Promise<PaginatedCommentsResponse> {
  'use cache';
  cacheLife('hours');
  const response = await fetch(
    `${API_URL}/series/${tmdbId}/comments?limit=${limit}`,
  );

  if (!response.ok) {
    return {
      items: [],
      total: 0,
      page: 1,
      limit,
      totalPages: 0,
    };
  }

  return (await response.json()) as PaginatedCommentsResponse;
}
