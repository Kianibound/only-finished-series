import {
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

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
