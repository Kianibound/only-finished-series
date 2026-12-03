import { IsBoolean } from 'class-validator';

export class UpdateWatchedFreshDto {
  @IsBoolean()
  fresh!: boolean;
}
