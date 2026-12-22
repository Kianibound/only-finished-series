import { IsString, Length } from 'class-validator';

export class ResetPasswordDto {
  @IsString()
  @Length(20, 200)
  token!: string;

  @IsString()
  @Length(8, 128, {
    message: 'password must be between 8 and 128 characters',
  })
  newPassword!: string;
}
