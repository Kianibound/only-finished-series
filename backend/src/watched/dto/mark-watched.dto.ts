import { Transform } from 'class-transformer';
import type { TransformFnParams } from 'class-transformer';
import { IsBoolean, IsDateString, IsOptional } from 'class-validator';

/** Accepts an ISO date string or epoch milliseconds; null stays null. */
function toIsoString({ value }: TransformFnParams): unknown {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }

  return value;
}

export class MarkWatchedDto {
  /**
   * Legacy flag, kept for older clients: true = just watched,
   * false = watched before. When watchedAt is sent it wins and fresh is
   * derived from it (a contradiction between the two is rejected).
   */
  @IsOptional()
  @IsBoolean()
  fresh?: boolean;

  /**
   * "Just watched" sends the current timestamp (ISO string or epoch ms);
   * "Watched before" sends null — no date is stored, so the mark counts
   * as watched but never lands in date-based recap/activity/goal stats.
   * Omitting the field keeps the legacy fresh-flag behaviour.
   */
  @IsOptional()
  @Transform(toIsoString)
  @IsDateString()
  watchedAt?: string | null;
}
