import { Body, Controller, Delete, Get, Put, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/auth.types';
import { SetWatchGoalDto } from './dto/set-watch-goal.dto';
import { WatchGoalService } from './watch-goal.service';
import type {
  WatchGoalHistoryItem,
  WatchGoalProgress,
} from './watch-goal.types';

@Controller('users/me')
@UseGuards(JwtAuthGuard)
export class WatchGoalController {
  constructor(private readonly watchGoalService: WatchGoalService) {}

  @Get('watch-goal')
  get(@CurrentUser() user: AccessTokenPayload): Promise<WatchGoalProgress> {
    return this.watchGoalService.get(user.sub);
  }

  @Put('watch-goal')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  set(
    @CurrentUser() user: AccessTokenPayload,
    @Body() dto: SetWatchGoalDto,
  ): Promise<WatchGoalProgress> {
    return this.watchGoalService.set(user.sub, dto.target);
  }

  @Delete('watch-goal')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  clear(@CurrentUser() user: AccessTokenPayload): Promise<{ cleared: true }> {
    return this.watchGoalService.clear(user.sub);
  }

  @Get('watch-goals')
  history(
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<WatchGoalHistoryItem[]> {
    return this.watchGoalService.history(user.sub);
  }
}
