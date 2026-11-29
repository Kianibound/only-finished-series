import { Type } from 'class-transformer';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

const SLUG_PATTERN = /^[a-z0-9-]+$/;

export class RandomSeriesQueryDto {
  @IsOptional()
  @IsString()
  @Matches(SLUG_PATTERN)
  genre?: string;

  @IsOptional()
  @IsIn(['SERIES', 'MINISERIES'])
  type?: 'SERIES' | 'MINISERIES';

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10)
  minRating?: number;
}
