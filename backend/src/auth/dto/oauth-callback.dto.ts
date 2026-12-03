import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class OAuthCallbackDto {
  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsString()
  @IsNotEmpty()
  state!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  guestToken?: string;
}
