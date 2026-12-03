import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/auth.types';
import {
  CurrentPuzzleQueryDto,
  GuessPuzzleDto,
  SharePuzzleDto,
} from './dto/puzzle.dto';
import { SuggestQueryDto } from './dto/suggest-query.dto';
import { OptionalJwtAuthGuard } from './guards/optional-jwt-auth.guard';
import { PuzzlesService } from './puzzles.service';
import type {
  CurrentPuzzleResponse,
  GuessPuzzleResponse,
  PuzzleStatsResponse,
  PuzzleSeriesSummary,
  SkipHintResponse,
} from './puzzles.types';

@Controller('puzzles')
export class PuzzlesController {
  constructor(private readonly puzzlesService: PuzzlesService) {}

  @Get('current')
  @UseGuards(OptionalJwtAuthGuard)
  current(
    @CurrentUser() user: AccessTokenPayload | undefined,
    @Query() query: CurrentPuzzleQueryDto,
  ): Promise<CurrentPuzzleResponse> {
    return this.puzzlesService.getCurrent(
      user?.sub ?? null,
      query.guestToken ?? null,
    );
  }

  @Get('me/stats')
  @UseGuards(JwtAuthGuard)
  stats(@CurrentUser() user: AccessTokenPayload): Promise<PuzzleStatsResponse> {
    return this.puzzlesService.stats(user.sub);
  }

  @Get(':id/suggest')
  @UseGuards(OptionalJwtAuthGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  suggest(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: SuggestQueryDto,
  ): Promise<{ items: PuzzleSeriesSummary[] }> {
    return this.puzzlesService.suggest(id, query.q);
  }

  @Post(':id/guess')
  @UseGuards(OptionalJwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  guess(
    @CurrentUser() user: AccessTokenPayload | undefined,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: GuessPuzzleDto,
    @Query() query: CurrentPuzzleQueryDto,
  ): Promise<GuessPuzzleResponse> {
    return this.puzzlesService.guess(
      user?.sub ?? null,
      query.guestToken ?? null,
      id,
      dto,
    );
  }

  @Post(':id/skip')
  @UseGuards(OptionalJwtAuthGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  skip(
    @CurrentUser() user: AccessTokenPayload | undefined,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: CurrentPuzzleQueryDto,
  ): Promise<SkipHintResponse> {
    return this.puzzlesService.skip(
      user?.sub ?? null,
      query.guestToken ?? null,
      id,
    );
  }

  @Post(':id/share')
  @UseGuards(OptionalJwtAuthGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  share(
    @CurrentUser() user: AccessTokenPayload | undefined,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SharePuzzleDto,
  ): Promise<{ recorded: boolean }> {
    return this.puzzlesService.share(user?.sub ?? null, id, dto.network);
  }
}
