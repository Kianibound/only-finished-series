import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/auth.types';
import { UpdateNameDto } from './dto/update-name.dto';
import { UsersService } from './users.service';
import type { ContributionsResponse, UserProfile } from './users.types';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  getMe(@CurrentUser() user: AccessTokenPayload): Promise<UserProfile> {
    return this.usersService.getProfile(user.sub);
  }

  @Get('me/contributions')
  getContributions(
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<ContributionsResponse> {
    return this.usersService.getContributions(user.sub);
  }

  @Patch('me')
  updateMe(
    @CurrentUser() user: AccessTokenPayload,
    @Body() dto: UpdateNameDto,
  ): Promise<UserProfile> {
    return this.usersService.updateName(user.sub, dto.name);
  }
}
