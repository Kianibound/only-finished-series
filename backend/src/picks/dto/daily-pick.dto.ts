import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

const DAILY_PICK_TYPES = ['SERIES', 'MINISERIES'] as const;

export class DrawDailyPickDto {
  @IsOptional()
  @IsIn(DAILY_PICK_TYPES)
  type?: (typeof DAILY_PICK_TYPES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(60)
  @Matches(/^[a-z0-9-]+$/)
  genre?: string;
}
