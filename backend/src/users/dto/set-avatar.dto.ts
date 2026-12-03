import { IsIn, IsOptional, IsString } from 'class-validator';

export class SetAvatarDto {
  @IsIn(['starter', 'provider'])
  source!: 'starter' | 'provider';

  @IsOptional()
  @IsString()
  starter?: string;
}
