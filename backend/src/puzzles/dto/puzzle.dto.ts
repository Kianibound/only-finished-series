import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const SHARE_NETWORKS = [
  'x',
  'telegram',
  'whatsapp',
  'instagram',
] as const;

export type ShareNetwork = (typeof SHARE_NETWORKS)[number];

export class CurrentPuzzleQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  guestToken?: string;
}

export class GuessPuzzleDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  seriesId?: number;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;
}

export class SharePuzzleDto {
  @IsIn(SHARE_NETWORKS)
  network!: ShareNetwork;
}
