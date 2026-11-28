import type { SeriesListItem } from '../series/series.types';

export type WatchlistSeries = Omit<SeriesListItem, 'id'>;

export interface PaginatedWatchlistResponse {
  items: WatchlistSeries[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AddWatchlistResponse {
  seriesId: number;
}
