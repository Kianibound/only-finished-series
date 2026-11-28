import type { SeriesType } from '../generated/prisma/client';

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

export interface ImportSeason {
  seasonNumber: number;
  episodeCount: number;
  airDate: Date | null;
  posterPath: string | null;
}

export interface SeriesImportData {
  tmdbId: number;
  title: string;
  originalTitle: string;
  persianTitle: null;
  overview: string;
  overviewFa: null;
  type: SeriesType;
  status: 'ENDED';
  firstAirYear: number | null;
  lastAirYear: number | null;
  seasonCount: number;
  episodeCount: number;
  voteAverage: number;
  voteCount: number;
  posterPath: string | null;
  backdropPath: string | null;
  genres: ImportGenre[];
  networks: ImportNetwork[];
  seasons: ImportSeason[];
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
