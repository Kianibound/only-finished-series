import type {
  GenreDetail,
  NetworkDetail,
  SeasonDetail,
  SeriesSummary,
} from './series-api';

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
}

export interface SeriesDetail extends SeriesSummary {
  genres: GenreDetail[];
  networks: NetworkDetail[];
  seasons: SeasonDetail[];
  credits: CreditDetail[];
  trailer: TrailerDetail | null;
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

// ISR: these fetches are cached for 1 hour (matching the detail page's
// `revalidate`). `cache: 'no-store'` would force the route dynamic and
// defeat ISR, so it must not come back here.
export async function fetchSeriesDetail(
  tmdbId: number,
): Promise<SeriesDetail | null> {
  const response = await fetch(`${API_URL}/series/${tmdbId}`, {
    next: { revalidate: 3600 },
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error('Could not load series');
  }

  return (await response.json()) as SeriesDetail;
}

export async function fetchSimilarSeries(
  tmdbId: number,
): Promise<SeriesSummary[]> {
  const response = await fetch(`${API_URL}/series/${tmdbId}/similar`, {
    next: { revalidate: 3600 },
  });

  if (!response.ok) {
    return [];
  }

  return (await response.json()) as SeriesSummary[];
}

export async function fetchInitialComments(
  tmdbId: number,
  limit = 20,
): Promise<PaginatedCommentsResponse> {
  const response = await fetch(
    `${API_URL}/series/${tmdbId}/comments?limit=${limit}`,
    { next: { revalidate: 3600 } },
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
