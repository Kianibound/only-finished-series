import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import type { ListSeriesQueryDto } from './dto/list-series-query.dto';
import type { RandomSeriesQueryDto } from './dto/random-series-query.dto';
import { buildSeriesOrderBy, buildSeriesWhere } from './series.query';
import type {
  GenreListItem,
  NetworkListItem,
  PaginatedSeriesResponse,
  RandomSeriesResponse,
  SeriesDetail,
} from './series.types';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

const SERIES_LIST_SELECT = {
  id: true,
  tmdbId: true,
  title: true,
  originalTitle: true,
  persianTitle: true,
  overview: true,
  overviewFa: true,
  type: true,
  status: true,
  firstAirYear: true,
  lastAirYear: true,
  seasonCount: true,
  episodeCount: true,
  voteAverage: true,
  voteCount: true,
  posterPath: true,
  backdropPath: true,
} satisfies Prisma.SeriesSelect;

const SERIES_RANDOM_SELECT = {
  tmdbId: true,
  title: true,
  originalTitle: true,
  persianTitle: true,
  overview: true,
  overviewFa: true,
  type: true,
  status: true,
  firstAirYear: true,
  lastAirYear: true,
  seasonCount: true,
  episodeCount: true,
  voteAverage: true,
  voteCount: true,
  posterPath: true,
  backdropPath: true,
} satisfies Prisma.SeriesSelect;

const SERIES_DETAIL_SELECT = {
  tmdbId: true,
  title: true,
  originalTitle: true,
  persianTitle: true,
  overview: true,
  overviewFa: true,
  type: true,
  status: true,
  firstAirYear: true,
  lastAirYear: true,
  seasonCount: true,
  episodeCount: true,
  voteAverage: true,
  voteCount: true,
  posterPath: true,
  backdropPath: true,
  genres: {
    select: {
      name: true,
      slug: true,
    },
    orderBy: {
      name: 'asc',
    },
  },
  networks: {
    select: {
      name: true,
      slug: true,
      logoPath: true,
    },
    orderBy: {
      name: 'asc',
    },
  },
  seasons: {
    select: {
      seasonNumber: true,
      episodeCount: true,
      airDate: true,
      posterPath: true,
    },
    orderBy: {
      seasonNumber: 'asc',
    },
  },
} satisfies Prisma.SeriesSelect;

@Injectable()
export class SeriesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListSeriesQueryDto): Promise<PaginatedSeriesResponse> {
    const page = query.page ?? DEFAULT_PAGE;
    const limit = Math.min(query.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
    const where = buildSeriesWhere(query);
    const orderBy = buildSeriesOrderBy(query.sort);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.series.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        select: SERIES_LIST_SELECT,
      }),
      this.prisma.series.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findRandom(query: RandomSeriesQueryDto): Promise<RandomSeriesResponse> {
    const where = buildSeriesWhere({
      genre: query.genre ? [query.genre] : undefined,
      type: query.type,
      minRating: query.minRating,
    });

    const total = await this.prisma.series.count({ where });

    if (total === 0) {
      throw new NotFoundException('No series match these filters');
    }

    const skip = Math.floor(Math.random() * total);
    const series = await this.prisma.series.findFirst({
      where,
      orderBy: { id: 'asc' },
      skip,
      take: 1,
      select: SERIES_RANDOM_SELECT,
    });

    if (!series) {
      throw new NotFoundException('No series match these filters');
    }

    return series;
  }

  async findByTmdbId(tmdbId: number): Promise<SeriesDetail> {
    const series = await this.prisma.series.findUnique({
      where: { tmdbId },
      select: SERIES_DETAIL_SELECT,
    });

    if (!series) {
      throw new NotFoundException('Series not found');
    }

    return series;
  }

  async listGenres(): Promise<GenreListItem[]> {
    return this.prisma.genre.findMany({
      where: {
        series: {
          some: {
            status: 'ENDED',
          },
        },
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
      },
    });
  }

  async listNetworks(): Promise<NetworkListItem[]> {
    return this.prisma.network.findMany({
      where: {
        series: {
          some: {
            status: 'ENDED',
          },
        },
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        logoPath: true,
      },
    });
  }
}
