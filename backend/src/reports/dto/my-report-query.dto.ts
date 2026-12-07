import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';

export class MyReportQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  tmdbId!: number;
}
