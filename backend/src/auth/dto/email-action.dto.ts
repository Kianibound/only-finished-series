import { IsEmail, MaxLength } from 'class-validator';

/** Body for resend-verification and forgot-password. */
export class EmailActionDto {
  @IsEmail({}, { message: 'email must be a valid email address' })
  @MaxLength(254)
  email!: string;
}
