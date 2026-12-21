import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export const ADMIN_REPORT_FILTERS = [
  'all',
  'pending',
  'confirmed',
  'dismissed',
] as const;

export type AdminReportFilter = (typeof ADMIN_REPORT_FILTERS)[number];

export class ListAdminReportsQueryDto {
  @IsOptional()
  @IsIn(ADMIN_REPORT_FILTERS)
  status?: AdminReportFilter;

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
