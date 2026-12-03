import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/auth.types';
import { DailyPickService } from './daily-pick.service';
import type { DailyPickResponse } from './daily-pick.types';
import { DrawDailyPickDto } from './dto/daily-pick.dto';

@Controller('users/me')
@UseGuards(JwtAuthGuard)
export class DailyPickController {
  constructor(private readonly dailyPickService: DailyPickService) {}

  @Get('daily-pick')
  getToday(
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<DailyPickResponse> {
    return this.dailyPickService.getToday(user.sub);
  }

  @Post('daily-pick')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  draw(
    @CurrentUser() user: AccessTokenPayload,
    @Body() dto: DrawDailyPickDto,
  ): Promise<DailyPickResponse> {
    return this.dailyPickService.draw(user.sub, dto);
  }

  @Post('daily-pick/reroll')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  reroll(
    @CurrentUser() user: AccessTokenPayload,
    @Body() dto: DrawDailyPickDto,
  ): Promise<DailyPickResponse> {
    return this.dailyPickService.reroll(user.sub, dto);
  }

  @Post('daily-pick/accept')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  accept(@CurrentUser() user: AccessTokenPayload): Promise<DailyPickResponse> {
    return this.dailyPickService.accept(user.sub);
  }
}
