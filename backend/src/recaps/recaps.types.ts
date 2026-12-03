import type { RecapPeriodDescriptor, RecapPeriodType } from './recap-time';

export interface RecapGenreStat {
  name: string;
  slug: string;
  minutes: number;
  count: number;
}

export interface RecapLongestSeries {
  tmdbId: number;
  title: string;
  minutes: number;
  episodeCount: number;
}

export interface RecapStats {
  seriesCount: number;
  totalMinutes: number;
  favouriteGenre: RecapGenreStat | null;
  topNetwork: RecapGenreStat | null;
  longestSeries: RecapLongestSeries | null;
}

export interface RecapResponse {
  periodType: RecapPeriodType;
  periodKey: string;
  label: string;
  empty: boolean;
  stats: RecapStats | null;
  builtAt: string | null;
}

export interface RecapPeriodsResponse {
  periods: RecapPeriodDescriptor[];
}
