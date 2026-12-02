import { Transform, Type } from 'class-transformer';
import type { TransformFnParams } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export const WATCHLIST_SORTS = ['recent', 'rating', 'rating-asc'] as const;

export type WatchlistSort = (typeof WATCHLIST_SORTS)[number];

export class ListWatchlistQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Transform(({ value }: TransformFnParams) => {
    if (value === undefined || value === null || value === '') {
      return value;
    }

    const numeric = Number(value);

    if (!Number.isFinite(numeric)) {
      return value;
    }

    return Math.min(Math.floor(numeric), 50);
  })
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;

  @IsOptional()
  @IsIn(WATCHLIST_SORTS)
  sort?: WatchlistSort;
}
