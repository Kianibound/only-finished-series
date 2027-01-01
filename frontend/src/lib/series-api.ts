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
  /** Blended worth-watching score; null = no rating data yet. */
  worthScore: number | null;
  posterPath: string | null;
  backdropPath: string | null;
  genres: GenreDetail[];
}

/** Normalize a series payload at the API boundary: payloads from an
 * older backend (or a stale cached snapshot) may omit worthScore or
 * genres entirely. Downstream code may then trust the types —
 * worthScore is always number|null, genres always an array. */
export function normalizeSeriesSummary<T extends SeriesSummary>(item: T): T {
  return {
    ...item,
    worthScore:
      typeof item.worthScore === 'number' && Number.isFinite(item.worthScore)
        ? item.worthScore
        : null,
    genres: Array.isArray(item.genres) ? item.genres : [],
  };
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

export interface TopRankedSeriesItem {
  rank: number;
  tmdbId: number;
  title: string;
  originalTitle: string;
  type: 'SERIES' | 'MINISERIES';
  firstAirYear: number | null;
  lastAirYear: number | null;
  seasonCount: number;
  episodeCount: number;
  /** Server-truncated overview excerpt; empty when none exists. */
  overview: string;
  /** Blended worth-watching score the ranking is sorted by. */
  worthScore: number;
  /** External sources behind the score; empty = site scores only. */
  sources: Array<'imdb' | 'tmdb'>;
  /** Site scores blended into worthScore. */
  siteScoreCount: number;
  combinedVotes: number;
  posterPath: string | null;
  backdropPath: string | null;
  genres: GenreDetail[];
}

export interface Top100Response {
  limit: number;
  minTmdbVotes: number;
  minImdbVotes: number;
  series: TopRankedSeriesItem[];
  miniseries: TopRankedSeriesItem[];
}

export interface RandomSeriesParams {
  genre?: string;
  type?: string;
  minRating?: number;
  /** Strict worthScore floor: score must be above this, not equal. */
  aboveRating?: number;
}

export interface SeriesListParams {
  q?: string;
  genre?: string;
  network?: string;
  region?: string;
  type?: string;
  year?: number;
  minRating?: number;
  /** Strict worthScore floor (score > value), e.g. home rail > 7. */
  aboveRating?: number;
  minVotes?: number;
  maxVotes?: number;
  sort?: string;
  page?: number;
  limit?: number;
}

export function fetchSeries(
  params: SeriesListParams,
): Promise<PaginatedSeriesResponse> {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }

  return apiFetch<PaginatedSeriesResponse>(`/series?${search.toString()}`).then(
    (response) => ({
      ...response,
      items: response.items.map(normalizeSeriesSummary),
    }),
  );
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

  if (params.aboveRating !== undefined) {
    search.set('aboveRating', String(params.aboveRating));
  }

  return apiFetch<SeriesSummary>(`/series/random?${search.toString()}`).then(
    normalizeSeriesSummary,
  );
}

export type PlanWindow = 'weekend' | 'week' | 'month';

export interface PlanItem extends SeriesSummary {
  totalRuntimeMinutes: number;
  runtimeEstimated: boolean;
  finishInDays: number;
  /** ISO date (YYYY-MM-DD) the run finishes at the planned pace. */
  finishDate: string;
}

export interface SeriesPlanResponse {
  window: PlanWindow;
  days: number;
  episodesPerDay: number;
  episodeBudget: number;
  items: PlanItem[];
}

export interface SeriesPlanParams {
  window: PlanWindow;
  genre?: string;
  exclude?: number[];
}

/**
 * Time-planner picks. Auth is optional: apiFetch sends the session
 * cookie when logged in, so the backend can hide watched series;
 * guests simply get the unfiltered plan.
 */
export function fetchSeriesPlan(
  params: SeriesPlanParams,
): Promise<SeriesPlanResponse> {
  const search = new URLSearchParams({ window: params.window });

  if (params.genre) {
    search.set('genre', params.genre);
  }

  if (params.exclude && params.exclude.length > 0) {
    search.set('exclude', params.exclude.join(','));
  }

  return apiFetch<SeriesPlanResponse>(`/series/plan?${search.toString()}`).then(
    (response) => ({
      ...response,
      items: (Array.isArray(response.items) ? response.items : []).map((item) =>
        normalizeSeriesSummary(item),
      ),
    }),
  );
}

export function fetchGenres(): Promise<Genre[]> {
  return apiFetch<Genre[]>('/series/genres');
}

export function fetchNetworks(): Promise<Network[]> {
  return apiFetch<Network[]>('/series/networks');
}
