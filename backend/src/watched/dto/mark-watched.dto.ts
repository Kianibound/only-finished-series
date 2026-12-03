import { IsBoolean, IsOptional } from 'class-validator';

export class MarkWatchedDto {
  @IsOptional()
  @IsBoolean()
  fresh?: boolean;
}
