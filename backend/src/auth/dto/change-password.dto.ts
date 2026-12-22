import { IsString, Length, MaxLength } from 'class-validator';

export class ChangePasswordDto {
  @IsString()
  @MaxLength(128)
  currentPassword!: string;

  @IsString()
  @Length(8, 128, {
    message: 'password must be between 8 and 128 characters',
  })
  newPassword!: string;
}
