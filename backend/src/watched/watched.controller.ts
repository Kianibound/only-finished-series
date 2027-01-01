import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/auth.types';
import { ListWatchedSeriesQueryDto } from './dto/list-watched-series-query.dto';
import { MarkWatchedDto } from './dto/mark-watched.dto';
import { UpdateWatchedFreshDto } from './dto/update-watched-fresh.dto';
import { WatchedService } from './watched.service';
import type {
  AddWatchedResponse,
  PaginatedWatchedSeriesResponse,
  WatchedActivityResponse,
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
    @Body() dto: MarkWatchedDto,
  ): Promise<AddWatchedResponse> {
    return this.watchedService.add(user.sub, tmdbId, dto);
  }

  @Get('series')
  listSeries(
    @CurrentUser() user: AccessTokenPayload,
    @Query() query: ListWatchedSeriesQueryDto,
  ): Promise<PaginatedWatchedSeriesResponse> {
    return this.watchedService.listSeries(user.sub, query);
  }

  @Get('stats')
  stats(
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<WatchedStatsResponse> {
    return this.watchedService.stats(user.sub);
  }

  @Get('activity')
  activity(
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<WatchedActivityResponse> {
    return this.watchedService.activity(user.sub);
  }

  @Get()
  list(@CurrentUser() user: AccessTokenPayload): Promise<WatchedListResponse> {
    return this.watchedService.list(user.sub);
  }

  @Patch(':tmdbId')
  setFresh(
    @CurrentUser() user: AccessTokenPayload,
    @Param('tmdbId', ParseIntPipe) tmdbId: number,
    @Body() dto: UpdateWatchedFreshDto,
  ): Promise<{ success: true }> {
    return this.watchedService.setFresh(
      user.sub,
      tmdbId,
      dto.fresh,
      dto.watchedAt,
    );
  }

  @Delete(':tmdbId')
  remove(
    @CurrentUser() user: AccessTokenPayload,
    @Param('tmdbId', ParseIntPipe) tmdbId: number,
  ): Promise<{ success: true }> {
    return this.watchedService.remove(user.sub, tmdbId);
  }
}
