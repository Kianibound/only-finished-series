import type { CreditRole, SeriesType } from '../generated/prisma/client';
import type { SeriesRegion, SeriesSort } from './dto/list-series-query.dto';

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

export interface SeriesDetail extends Omit<SeriesListItem, 'id'> {
  genres: GenreDetail[];
  networks: NetworkDetail[];
  seasons: SeasonDetail[];
  credits: CreditDetail[];
  trailer: TrailerDetail | null;
}

export type RandomSeriesResponse = Omit<SeriesListItem, 'id'>;

export interface PaginatedSeriesResponse {
  items: SeriesListItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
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
