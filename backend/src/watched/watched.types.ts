export interface WatchedListItem {
  tmdbId: number;
  fresh: boolean | null;
}

export interface WatchedListResponse {
  items: WatchedListItem[];
  total: number;
}

export interface AddWatchedResponse {
  tmdbId: number;
}

export interface WatchedStatsResponse {
  watchedCount: number;
  totalMinutes: number;
}

export interface WatchedActivitySeries {
  tmdbId: number;
  title: string;
  originalTitle: string;
}

export interface WatchedActivityDay {
  /** Tehran calendar day, `YYYY-MM-DD`. */
  date: string;
  count: number;
  series: WatchedActivitySeries[];
}

export interface WatchedActivityResponse {
  days: WatchedActivityDay[];
  total: number;
  startDate: string;
  endDate: string;
}

export type WatchedSeriesItem = Omit<
  import('../series/series.types').SeriesListItem,
  'id'
> & {
  fresh: boolean | null;
};

export interface PaginatedWatchedSeriesResponse {
  items: WatchedSeriesItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
