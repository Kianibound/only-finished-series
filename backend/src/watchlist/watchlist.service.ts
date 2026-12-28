import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { BadgesService } from '../badges/badges.service';
import { buildSeriesWhere } from '../series/series.query';
import type { AddWatchlistItemDto } from './dto/add-watchlist-item.dto';
import type { ListWatchlistQueryDto } from './dto/list-watchlist-query.dto';
import type { WatchlistSort } from './dto/list-watchlist-query.dto';
import type {
  AddWatchlistResponse,
  PaginatedWatchlistResponse,
} from './watchlist.types';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

const WATCHLIST_SERIES_SELECT = {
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
  worthScore: true,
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
} satisfies Prisma.SeriesSelect;

function buildOrderBy(
  sort: WatchlistSort | undefined,
): Prisma.WatchlistItemOrderByWithRelationInput[] {
  switch (sort) {
    case 'rating':
      return [
        { series: { worthScore: { sort: 'desc', nulls: 'last' } } },
        { series: { voteCount: 'desc' } },
        { id: 'asc' },
      ];
    case 'rating-asc':
      return [
        { series: { worthScore: { sort: 'asc', nulls: 'last' } } },
        { series: { voteCount: 'desc' } },
        { id: 'asc' },
      ];
    case 'popular':
      return [
        { series: { voteCount: 'desc' } },
        { series: { worthScore: { sort: 'desc', nulls: 'last' } } },
        { id: 'asc' },
      ];
    case 'newest':
      return [
        { series: { firstAirYear: { sort: 'desc', nulls: 'last' } } },
        { series: { tmdbId: 'desc' } },
      ];
    case 'oldest':
      return [
        { series: { firstAirYear: { sort: 'asc', nulls: 'last' } } },
        { series: { tmdbId: 'asc' } },
      ];
    case 'recent':
    default:
      return [{ createdAt: 'desc' }, { id: 'desc' }];
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

@Injectable()
export class WatchlistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly badges?: BadgesService,
  ) {}

  async add(
    userId: number,
    dto: AddWatchlistItemDto,
  ): Promise<AddWatchlistResponse> {
    const series = await this.prisma.series.findUnique({
      where: { tmdbId: dto.seriesId },
      select: { id: true },
    });

    if (!series) {
      throw new NotFoundException('Series not found');
    }

    try {
      await this.prisma.watchlistItem.create({
        data: {
          userId,
          seriesId: series.id,
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException('Series is already in the watchlist');
      }

      throw error;
    }

    try {
      await this.badges?.recheckWatchlist(userId);
    } catch {
      // Badge awards never block the watchlist add.
    }

    return { seriesId: dto.seriesId };
  }

  async list(
    userId: number,
    query: ListWatchlistQueryDto,
  ): Promise<PaginatedWatchlistResponse> {
    const page = query.page ?? DEFAULT_PAGE;
    const limit = Math.min(query.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
    const hasSeriesFilter =
      query.genre !== undefined ||
      query.network !== undefined ||
      query.type !== undefined ||
      query.year !== undefined ||
      query.minRating !== undefined;
    const where: Prisma.WatchlistItemWhereInput = hasSeriesFilter
      ? {
          userId,
          series: buildSeriesWhere({
            genre: query.genre ? [query.genre] : undefined,
            network: query.network ? [query.network] : undefined,
            type: query.type,
            year: query.year,
            minRating: query.minRating,
          }),
        }
      : { userId };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.watchlistItem.findMany({
        where,
        orderBy: buildOrderBy(query.sort),
        skip: (page - 1) * limit,
        take: limit,
        select: {
          series: {
            select: WATCHLIST_SERIES_SELECT,
          },
        },
      }),
      this.prisma.watchlistItem.count({
        where,
      }),
    ]);

    return {
      items: items.map((item) => item.series),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async remove(userId: number, tmdbId: number): Promise<{ success: true }> {
    const result = await this.prisma.watchlistItem.deleteMany({
      where: {
        userId,
        series: {
          is: { tmdbId },
        },
      },
    });

    if (result.count === 0) {
      throw new NotFoundException('Watchlist item not found');
    }

    return { success: true };
  }
}
