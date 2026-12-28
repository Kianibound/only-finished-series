import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ListSeriesQueryDto } from './dto/list-series-query.dto';
import { RandomSeriesQueryDto } from './dto/random-series-query.dto';
import { SeriesService } from './series.service';
import type {
  GenreListItem,
  NetworkListItem,
  PaginatedSeriesResponse,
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
