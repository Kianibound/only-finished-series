import type { CreditRole, SeriesType } from '../generated/prisma/client';

export interface ImportGenre {
  tmdbId: number;
  name: string;
  slug: string;
}

export interface ImportNetwork {
  tmdbId: number;
  name: string;
  slug: string;
  logoPath: string | null;
}

export interface ImportCredit {
  personTmdbId: number;
  name: string;
  role: CreditRole;
  character: string | null;
  order: number | null;
  profilePath: string | null;
}

export interface ImportSeason {
  seasonNumber: number;
  episodeCount: number;
  airDate: Date | null;
  posterPath: string | null;
}

export interface ImportTrailer {
  site: string;
  key: string;
  type: string;
}

export interface SeriesExternalIds {
  imdbId: string | null;
  tvdbId: string | null;
}

export interface SeriesImportData {
  tmdbId: number;
  title: string;
  originalTitle: string;
  originalLanguage: string | null;
  originCountry: string | null;
  externalIds?: SeriesExternalIds;
  persianTitle: null;
  overview: string;
  overviewFa: null;
  type: SeriesType;
  status: 'ENDED' | 'CANCELED';
  firstAirYear: number | null;
  lastAirYear: number | null;
  seasonCount: number;
  episodeCount: number;
  episodeRuntime: number | null;
  voteAverage: number;
  voteCount: number;
  posterPath: string | null;
  backdropPath: string | null;
  genres: ImportGenre[];
  networks: ImportNetwork[];
  seasons: ImportSeason[];
  credits: ImportCredit[];
  trailer: ImportTrailer | null;
}

export type MappingSkipReason =
  'unsupported_type' | 'not_ended' | 'missing_title';

export type SeriesMappingResult =
  | { ok: true; data: SeriesImportData }
  | { ok: false; tmdbId: number; reason: MappingSkipReason };

export interface ImportSummary {
  discovered: number;
  mapped: number;
  imported: number;
  skipped: number;
  failed: number;
}
