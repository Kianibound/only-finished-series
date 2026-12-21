import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export const ADMIN_COMMENT_FILTERS = [
  'all',
  'reported',
  'hidden',
  'series',
] as const;

export type AdminCommentFilter = (typeof ADMIN_COMMENT_FILTERS)[number];

export class ListAdminCommentsQueryDto {
  @IsOptional()
  @IsIn(ADMIN_COMMENT_FILTERS)
  filter?: AdminCommentFilter;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  series?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
