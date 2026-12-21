import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export const ADMIN_SUGGESTION_FILTERS = [
  'all',
  'pending',
  'approved',
  'rejected',
] as const;

export type AdminSuggestionFilter = (typeof ADMIN_SUGGESTION_FILTERS)[number];

export class ListAdminSuggestionsQueryDto {
  @IsOptional()
  @IsIn(ADMIN_SUGGESTION_FILTERS)
  status?: AdminSuggestionFilter;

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
