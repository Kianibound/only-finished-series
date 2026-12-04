import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class SuggestQueryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  q!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  guestToken?: string;
}
