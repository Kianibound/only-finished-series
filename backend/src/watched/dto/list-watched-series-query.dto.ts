import { Transform, Type } from 'class-transformer';
import type { TransformFnParams } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class ListWatchedSeriesQueryDto {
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
