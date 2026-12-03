import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/auth.types';
import { ShareRecapDto } from './dto/share-recap.dto';
import { RecapsService } from './recaps.service';
import type { RecapPeriodsResponse, RecapResponse } from './recaps.types';

@Controller('users/me')
@UseGuards(JwtAuthGuard)
export class RecapsController {
  constructor(private readonly recapsService: RecapsService) {}

  @Get('recaps')
  listPeriods(): RecapPeriodsResponse {
    return this.recapsService.listPeriods();
  }

  @Get('recaps/:period')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  getRecap(
    @CurrentUser() user: AccessTokenPayload,
    @Param('period') period: string,
  ): Promise<RecapResponse> {
    return this.recapsService.getRecap(user.sub, period);
  }

  @Post('recaps/:period/share')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  share(
    @CurrentUser() user: AccessTokenPayload,
    @Param('period') period: string,
    @Body() dto: ShareRecapDto,
  ): Promise<{ recorded: true }> {
    return this.recapsService.recordShare(user.sub, period, dto.network);
  }
}
