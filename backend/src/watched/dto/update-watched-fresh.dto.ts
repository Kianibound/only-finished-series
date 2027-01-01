import { IsBoolean, IsDateString, IsOptional } from 'class-validator';

export class UpdateWatchedFreshDto {
  @IsBoolean()
  fresh!: boolean;

  /**
   * Optional, for clients that send the watch moment alongside the
   * flag (the frontend used to, and the strict ValidationPipe
   * rejected the whole PATCH because this field was missing here —
   * "Watched before" silently did nothing). When sent it must agree
   * with `fresh`: a timestamp for just-watched, null for
   * watched-before; a contradiction is rejected in the service.
   */
  @IsOptional()
  @IsDateString()
  watchedAt?: string | null;
}
