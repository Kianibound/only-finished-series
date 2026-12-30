import type { CreditRole, SeriesType } from '../generated/prisma/client';
import type { SeriesRegion, SeriesSort } from './dto/list-series-query.dto';

export interface GenreDetail {
  name: string;
  slug: string;
}

export interface SeriesListItem {
  id: number;
  tmdbId: number;
  title: string;
  originalTitle: string;
  persianTitle: string | null;
  overview: string;
  overviewFa: string | null;
  type: SeriesType;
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

export interface NetworkDetail {
  name: string;
  slug: string;
  logoPath: string | null;
}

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

export interface SeasonDetail {
  seasonNumber: number;
  episodeCount: number;
  airDate: Date | null;
  posterPath: string | null;
}

export interface EpisodeRatingDetail {
  seasonNumber: number;
  episodeNumber: number;
  rating: number;
  votes: number;
}

export interface SeriesDetail extends Omit<SeriesListItem, 'id'> {
  networks: NetworkDetail[];
  seasons: SeasonDetail[];
  credits: CreditDetail[];
  trailer: TrailerDetail | null;
  /** IMDb per-episode ratings for the chart; empty = no data. */
  episodeRatings: EpisodeRatingDetail[];
}

export type RandomSeriesResponse = Omit<SeriesListItem, 'id'>;

export interface PaginatedSeriesResponse {
  items: SeriesListItem[];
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
  type: SeriesType;
  firstAirYear: number | null;
  lastAirYear: number | null;
  seasonCount: number;
  episodeCount: number;
  /**
   * Overview excerpt for the card info column, truncated server-side
   * (see top-100.ts) so the cached both-tabs payload stays bounded;
   * empty string when the series has no overview.
   */
  overview: string;
  /** Blended worth-watching score the ranking is sorted by. */
  worthScore: number;
  /** External sources behind the score; empty = site scores only. */
  sources: Array<'imdb' | 'tmdb'>;
  /** Site (SeriesVerdict) scores blended into worthScore. */
  siteScoreCount: number;
  /** TMDB votes + IMDb votes, for display/tie-break transparency. */
  combinedVotes: number;
  posterPath: string | null;
  backdropPath: string | null;
  genres: GenreDetail[];
}

export interface Top100Response {
  limit: number;
  /** Eligibility thresholds, echoed so the UI can state them honestly. */
  minTmdbVotes: number;
  minImdbVotes: number;
  series: TopRankedSeriesItem[];
  miniseries: TopRankedSeriesItem[];
}

export interface GenreListItem {
  id: number;
  name: string;
  slug: string;
}

export interface NetworkListItem {
  id: number;
  name: string;
  slug: string;
  logoPath: string | null;
}

export interface SeriesListQuery {
  q?: string;
  genre?: string[];
  network?: string[];
  region?: SeriesRegion;
  type?: 'SERIES' | 'MINISERIES';
  year?: number;
  minRating?: number;
  minVotes?: number;
  maxVotes?: number;
  sort?: SeriesSort;
  page?: number;
  limit?: number;
}
