import { Transform, Type } from 'class-transformer';
import type { TransformFnParams } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

export const WATCHLIST_SORTS = [
  'recent',
  'popular',
  'rating',
  'rating-asc',
  'newest',
  'oldest',
] as const;

export type WatchlistSort = (typeof WATCHLIST_SORTS)[number];

const SLUG_PATTERN = /^[a-z0-9-]+$/;

function emptyToUndefined({ value }: TransformFnParams): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export class ListWatchlistQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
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

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @Matches(SLUG_PATTERN)
  genre?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @Matches(SLUG_PATTERN)
  network?: string;

  @IsOptional()
  @IsIn(['SERIES', 'MINISERIES'])
  type?: 'SERIES' | 'MINISERIES';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  @Max(2100)
  year?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10)
  minRating?: number;
}
