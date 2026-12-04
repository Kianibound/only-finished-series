import { IsInt, Max, Min } from 'class-validator';

export class SetWatchGoalDto {
  @IsInt()
  @Min(1)
  @Max(500)
  target!: number;
}
