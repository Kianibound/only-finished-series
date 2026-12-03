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
