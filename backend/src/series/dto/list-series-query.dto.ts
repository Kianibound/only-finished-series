import { Transform, Type } from 'class-transformer';
import type { TransformFnParams } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const SERIES_SORTS = [
  'popular',
  'rating',
  'rating-asc',
  'newest',
  'oldest',
] as const;

export type SeriesSort = (typeof SERIES_SORTS)[number];

export const SERIES_REGIONS = [
  'british',
  'european',
  'korean',
  'japanese',
  'turkish',
] as const;

export type SeriesRegion = (typeof SERIES_REGIONS)[number];

const SLUG_PATTERN = /^[a-z0-9-]+$/;

function toSlugArray({ value }: TransformFnParams): unknown {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return value;
}

export class ListSeriesQueryDto {
  @IsOptional()
  @IsString()
  @Transform(({ value }: TransformFnParams) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @MaxLength(200)
  q?: string;

  @IsOptional()
  @Transform(toSlugArray)
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  @Matches(SLUG_PATTERN, { each: true })
  genre?: string[];

  @IsOptional()
  @Transform(toSlugArray)
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  @Matches(SLUG_PATTERN, { each: true })
  network?: string[];

  @IsOptional()
  @IsIn(SERIES_REGIONS)
  region?: SeriesRegion;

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

  /** Strict worthScore floor: score must be above this, not equal. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10)
  aboveRating?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  minVotes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  maxVotes?: number;

  @IsOptional()
  @IsIn(SERIES_SORTS)
  sort?: SeriesSort;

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
}
