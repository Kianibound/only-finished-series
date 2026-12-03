import {
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/auth.types';
import { WatchedService } from './watched.service';
import type {
  AddWatchedResponse,
  WatchedListResponse,
  WatchedStatsResponse,
} from './watched.types';

@Controller('watched')
@UseGuards(JwtAuthGuard)
export class WatchedController {
  constructor(private readonly watchedService: WatchedService) {}

  @Post(':tmdbId')
  add(
    @CurrentUser() user: AccessTokenPayload,
    @Param('tmdbId', ParseIntPipe) tmdbId: number,
  ): Promise<AddWatchedResponse> {
    return this.watchedService.add(user.sub, tmdbId);
  }

  @Get('stats')
  stats(
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<WatchedStatsResponse> {
    return this.watchedService.stats(user.sub);
  }

  @Get()
  list(@CurrentUser() user: AccessTokenPayload): Promise<WatchedListResponse> {
    return this.watchedService.list(user.sub);
  }

  @Delete(':tmdbId')
  remove(
    @CurrentUser() user: AccessTokenPayload,
    @Param('tmdbId', ParseIntPipe) tmdbId: number,
  ): Promise<{ success: true }> {
    return this.watchedService.remove(user.sub, tmdbId);
  }
}
