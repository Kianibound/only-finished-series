import { Controller, Get, Query } from '@nestjs/common';
import { ListSeriesQueryDto } from './dto/list-series-query.dto';
import { SeriesService } from './series.service';
import type {
  GenreListItem,
  NetworkListItem,
  PaginatedSeriesResponse,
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

  @Get()
  list(@Query() query: ListSeriesQueryDto): Promise<PaginatedSeriesResponse> {
    return this.seriesService.list(query);
  }
}
