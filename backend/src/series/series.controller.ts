import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ListSeriesQueryDto } from './dto/list-series-query.dto';
import { SeriesService } from './series.service';
import type {
  GenreListItem,
  NetworkListItem,
  PaginatedSeriesResponse,
  SeriesDetail,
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
