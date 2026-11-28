import { IsInt, Min } from 'class-validator';

export class AddWatchlistItemDto {
  @IsInt()
  @Min(1)
  seriesId!: number;
}
