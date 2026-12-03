import type { GenreDetail, SeriesListItem } from '../series/series.types';

export type DailyPickSeries = Omit<SeriesListItem, 'id'> & {
  episodeRuntime: number | null;
  genres: GenreDetail[];
};

export type DailyPickReason =
  'empty-watchlist' | 'no-match' | 'no-other-match' | 'already-rerolled';

export interface DailyPickResponse {
  dayKey: string;
  series: DailyPickSeries | null;
  previousSeries: DailyPickSeries | null;
  rerolled: boolean;
  accepted: boolean;
  reason: DailyPickReason | null;
}
