import { Transform, Type } from 'class-transformer';
import type { TransformFnParams } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  MaxLength,
  Min,
} from 'class-validator';
import { REPORT_REASONS } from '../reports.types';
import type { ReportReason } from '../reports.types';

function normalizeEmail({ value }: TransformFnParams): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  const normalized = value.trim().toLowerCase();
  return normalized.length > 0 ? normalized : undefined;
}

export class CreateReportDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  tmdbId!: number;

  @IsIn(REPORT_REASONS)
  reason!: ReportReason;

  /**
   * Required for guests. Logged-in reporters may omit it, in which case
   * the account email is stored instead; a provided email always wins.
   * The service enforces the guest requirement because it depends on auth.
   */
  @IsOptional()
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(254)
  email?: string;
}
