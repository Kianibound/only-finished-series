import { Transform } from 'class-transformer';
import type { TransformFnParams } from 'class-transformer';
import { IsString, Length, Matches } from 'class-validator';

export class UpdateNameDto {
  @Transform(({ value }: TransformFnParams) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(2, 50, { message: 'name must be between 2 and 50 characters' })
  @Matches(/\S/, { message: 'name must not be blank' })
  name!: string;
}
