import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/auth.types';
import { AddWatchlistItemDto } from './dto/add-watchlist-item.dto';
import { ListWatchlistQueryDto } from './dto/list-watchlist-query.dto';
import { WatchlistService } from './watchlist.service';
import type {
  AddWatchlistResponse,
  PaginatedWatchlistResponse,
} from './watchlist.types';

@Controller('watchlist')
@UseGuards(JwtAuthGuard)
export class WatchlistController {
  constructor(private readonly watchlistService: WatchlistService) {}

  @Post()
  add(
    @CurrentUser() user: AccessTokenPayload,
    @Body() dto: AddWatchlistItemDto,
  ): Promise<AddWatchlistResponse> {
    return this.watchlistService.add(user.sub, dto);
  }

  @Get()
  list(
    @CurrentUser() user: AccessTokenPayload,
    @Query() query: ListWatchlistQueryDto,
  ): Promise<PaginatedWatchlistResponse> {
    return this.watchlistService.list(user.sub, query);
  }

  @Delete(':seriesId')
  remove(
    @CurrentUser() user: AccessTokenPayload,
    @Param('seriesId', ParseIntPipe) seriesId: number,
  ): Promise<{ success: true }> {
    return this.watchlistService.remove(user.sub, seriesId);
  }
}
