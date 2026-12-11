import { apiFetch } from './api-client';

export interface Genre {
  id: number;
  name: string;
  slug: string;
}

export interface Network {
  id: number;
  name: string;
  slug: string;
  logoPath: string | null;
}

export interface SeriesSummary {
  tmdbId: number;
  title: string;
  originalTitle: string;
  persianTitle: string | null;
  overview: string;
  overviewFa: string | null;
  type: 'SERIES' | 'MINISERIES';
  status: string;
  firstAirYear: number | null;
  lastAirYear: number | null;
  seasonCount: number;
  episodeCount: number;
  voteAverage: number;
  voteCount: number;
  posterPath: string | null;
  backdropPath: string | null;
}

export interface GenreDetail {
  name: string;
  slug: string;
}

export interface NetworkDetail {
  name: string;
  slug: string;
  logoPath: string | null;
}

export interface SeasonDetail {
  seasonNumber: number;
  episodeCount: number;
  airDate: string | null;
  posterPath: string | null;
}

export interface PaginatedSeriesResponse {
  items: SeriesSummary[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface RandomSeriesParams {
  genre?: string;
  type?: string;
  minRating?: number;
}

export interface SeriesListParams {
  q?: string;
  genre?: string;
  network?: string;
  region?: string;
  type?: string;
  year?: number;
  minRating?: number;
  minVotes?: number;
  maxVotes?: number;
  sort?: string;
  page?: number;
  limit?: number;
}

export const TMDB_POSTER_BASE = 'https://image.tmdb.org/t/p/w500';

export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';

export function fetchSeries(
  params: SeriesListParams,
): Promise<PaginatedSeriesResponse> {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }

  return apiFetch<PaginatedSeriesResponse>(`/series?${search.toString()}`);
}

export function fetchRandomSeries(
  params: RandomSeriesParams = {},
): Promise<SeriesSummary> {
  const search = new URLSearchParams();

  if (params.genre) {
    search.set('genre', params.genre);
  }

  if (params.type) {
    search.set('type', params.type);
  }

  if (params.minRating !== undefined) {
    search.set('minRating', String(params.minRating));
  }

  return apiFetch<SeriesSummary>(`/series/random?${search.toString()}`);
}

export function fetchGenres(): Promise<Genre[]> {
  return apiFetch<Genre[]>('/series/genres');
}

export function fetchNetworks(): Promise<Network[]> {
  return apiFetch<Network[]>('/series/networks');
}
