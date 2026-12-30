import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/auth.types';
import { ListSeriesQueryDto } from './dto/list-series-query.dto';
import { PlanSeriesQueryDto } from './dto/plan-series-query.dto';
import { RandomSeriesQueryDto } from './dto/random-series-query.dto';
import { SeriesService } from './series.service';
import type {
  GenreListItem,
  NetworkListItem,
  PaginatedSeriesResponse,
  PlanSeriesResponse,
  RandomSeriesResponse,
  SeriesDetail,
  SeriesListItem,
  Top100Response,
} from './series.types';

@Controller('series')
export class SeriesController {
  constructor(private readonly seriesService: SeriesService) {}

  @Get('genres')
  listGenres(): Promise<GenreListItem[]> {
    return this.seriesService.listGenres();
  }

  @Get('networks')
  listNetworks(): Promise<NetworkListItem[]> {
    return this.seriesService.listNetworks();
  }

  @Get('top-100')
  top100(): Promise<Top100Response> {
    return this.seriesService.top100();
  }

  @Get('random')
  getRandom(
    @Query() query: RandomSeriesQueryDto,
  ): Promise<RandomSeriesResponse> {
    return this.seriesService.findRandom(query);
  }

  /**
   * Time planner. Declared before ':id' so "plan" is never parsed as
   * a tmdbId. Optional auth: guests plan against the full catalogue,
   * logged-in callers get their watched series excluded (an invalid
   * or expired cookie counts as guest, never an error).
   */
  @Get('plan')
  @UseGuards(OptionalJwtAuthGuard)
  plan(
    @CurrentUser() user: AccessTokenPayload | undefined,
    @Query() query: PlanSeriesQueryDto,
  ): Promise<PlanSeriesResponse> {
    return this.seriesService.plan(user?.sub ?? null, query);
  }

  @Get(':id/similar')
  getSimilar(
    @Param('id', ParseIntPipe) tmdbId: number,
  ): Promise<SeriesListItem[]> {
    return this.seriesService.findSimilarByTmdbId(tmdbId);
  }

  @Get(':id')
  getByTmdbId(
    @Param('id', ParseIntPipe) tmdbId: number,
  ): Promise<SeriesDetail> {
    return this.seriesService.findByTmdbId(tmdbId);
  }

  @Get()
  list(@Query() query: ListSeriesQueryDto): Promise<PaginatedSeriesResponse> {
    return this.seriesService.list(query);
  }
}
