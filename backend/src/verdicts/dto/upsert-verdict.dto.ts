import { IsInt, Max, Min } from 'class-validator';

export class UpsertVerdictDto {
  @IsInt()
  @Min(1)
  @Max(10)
  score!: number;
}
