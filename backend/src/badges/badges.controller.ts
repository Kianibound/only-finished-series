import { Controller, Get, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/auth.types';
import { BadgesService } from './badges.service';
import type { UserBadgeItem } from './badge-rules';

@Controller('users/me')
@UseGuards(JwtAuthGuard)
export class BadgesController {
  constructor(private readonly badgesService: BadgesService) {}

  @Get('badges')
  list(
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<{ badges: UserBadgeItem[] }> {
    return this.badgesService.list(user.sub).then((badges) => ({ badges }));
  }
}
