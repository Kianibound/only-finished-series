export interface WatchedListResponse {
  items: number[];
  total: number;
}

export interface AddWatchedResponse {
  tmdbId: number;
}

export interface WatchedStatsResponse {
  watchedCount: number;
  totalMinutes: number;
}
