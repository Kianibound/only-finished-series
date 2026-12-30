import { Transform } from 'class-transformer';
import type { TransformFnParams } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PLAN_WINDOWS, type PlanWindow } from '../time-planner';

const SLUG_PATTERN = /^[a-z0-9-]+$/;

/**
 * Parses ?exclude=1396,66732 into tmdbIds. Non-numeric parts become
 * NaN and fail @IsInt below instead of being silently dropped, so a
 * malformed exclude list is a 400, never a quietly wrong plan.
 */
function toTmdbIdArray({ value }: TransformFnParams): unknown {
  const parts: string[] = [];

  if (typeof value === 'string') {
    parts.push(...value.split(','));
  } else if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === 'string') {
        parts.push(...item.split(','));
      } else {
        return value;
      }
    }
  } else {
    return value;
  }

  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => Number(part));
}

export class PlanSeriesQueryDto {
  @IsIn(PLAN_WINDOWS)
  window!: PlanWindow;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Matches(SLUG_PATTERN)
  genre?: string;

  @IsOptional()
  @Transform(toTmdbIdArray)
  @IsArray()
  @ArrayMaxSize(50)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(10_000_000, { each: true })
  exclude?: number[];
}
