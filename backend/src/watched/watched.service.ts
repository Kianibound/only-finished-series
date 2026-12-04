import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { BadgesService } from '../badges/badges.service';
import type { SeriesListItem } from '../series/series.types';
import { activityWindow, tehranDayKey } from './activity-time';
import type { ListWatchedSeriesQueryDto } from './dto/list-watched-series-query.dto';
import type {
  AddWatchedResponse,
  PaginatedWatchedSeriesResponse,
  WatchedActivityDay,
  WatchedActivityResponse,
  WatchedActivitySeries,
  WatchedListResponse,
  WatchedStatsResponse,
} from './watched.types';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

const WATCHED_SERIES_SELECT = {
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
} satisfies Record<keyof Omit<SeriesListItem, 'id'>, true>;

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

@Injectable()
export class WatchedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly badges?: BadgesService,
  ) {}

  async add(
    userId: number,
    tmdbId: number,
    fresh: boolean = true,
  ): Promise<AddWatchedResponse> {
    const series = await this.prisma.series.findUnique({
      where: { tmdbId },
      select: { id: true },
    });

    if (!series) {
      throw new NotFoundException('Series not found');
    }

    try {
      await this.prisma.watchedSeries.create({
        data: {
          userId,
          seriesId: series.id,
          fresh,
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException('Series is already marked as watched');
      }

      throw error;
    }

    try {
      await this.badges?.recheckWatched(userId);
    } catch {
      // Badge awards never block the watched mark.
    }

    return { tmdbId };
  }

  async list(userId: number): Promise<WatchedListResponse> {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.watchedSeries.findMany({
        where: { userId },
        orderBy: [{ watchedAt: 'desc' }, { id: 'desc' }],
        select: {
          fresh: true,
          series: {
            select: { tmdbId: true },
          },
        },
      }),
      this.prisma.watchedSeries.count({
        where: { userId },
      }),
    ]);

    return {
      items: items.map((item) => ({
        tmdbId: item.series.tmdbId,
        fresh: item.fresh,
      })),
      total,
    };
  }

  async listSeries(
    userId: number,
    query: ListWatchedSeriesQueryDto,
  ): Promise<PaginatedWatchedSeriesResponse> {
    const page = query.page ?? DEFAULT_PAGE;
    const limit = Math.min(query.limit ?? DEFAULT_LIMIT, MAX_LIMIT);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.watchedSeries.findMany({
        where: { userId },
        orderBy: [{ watchedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          fresh: true,
          series: {
            select: WATCHED_SERIES_SELECT,
          },
        },
      }),
      this.prisma.watchedSeries.count({
        where: { userId },
      }),
    ]);

    return {
      items: items.map((item) => ({ ...item.series, fresh: item.fresh })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async remove(userId: number, tmdbId: number): Promise<{ success: true }> {
    const [, result] = await this.prisma.$transaction([
      this.prisma.seriesVerdict.deleteMany({
        where: {
          userId,
          series: {
            is: { tmdbId },
          },
        },
      }),
      this.prisma.watchedSeries.deleteMany({
        where: {
          userId,
          series: {
            is: { tmdbId },
          },
        },
      }),
    ]);

    if (result.count === 0) {
      throw new NotFoundException('Watched series not found');
    }

    return { success: true };
  }

  async setFresh(
    userId: number,
    tmdbId: number,
    fresh: boolean,
  ): Promise<{ success: true }> {
    const result = await this.prisma.watchedSeries.updateMany({
      where: {
        userId,
        series: {
          is: { tmdbId },
        },
      },
      data: { fresh },
    });

    if (result.count === 0) {
      throw new NotFoundException('Watched series not found');
    }

    return { success: true };
  }

  async stats(userId: number): Promise<WatchedStatsResponse> {
    const items = await this.prisma.watchedSeries.findMany({
      where: { userId },
      select: {
        series: {
          select: {
            episodeCount: true,
            episodeRuntime: true,
          },
        },
      },
    });

    let totalMinutes = 0;

    for (const item of items) {
      const { episodeCount, episodeRuntime } = item.series;

      if (episodeRuntime !== null) {
        totalMinutes += episodeCount * episodeRuntime;
      }
    }

    return { watchedCount: items.length, totalMinutes };
  }

  async activity(
    userId: number,
    now: Date = new Date(),
  ): Promise<WatchedActivityResponse> {
    const window = activityWindow(now);

    const items = await this.prisma.watchedSeries.findMany({
      where: {
        userId,
        fresh: true,
        watchedAt: { gte: window.start, lt: window.end },
      },
      orderBy: [{ watchedAt: 'asc' }, { id: 'asc' }],
      select: {
        watchedAt: true,
        series: {
          select: { tmdbId: true, title: true, originalTitle: true },
        },
      },
    });

    const byDay = new Map<string, WatchedActivitySeries[]>();

    for (const item of items) {
      const date = tehranDayKey(item.watchedAt);
      const series = byDay.get(date) ?? [];

      series.push(item.series);
      byDay.set(date, series);
    }

    const days: WatchedActivityDay[] = [...byDay.entries()].map(
      ([date, series]) => ({ date, count: series.length, series }),
    );

    return {
      days,
      total: items.length,
      startDate: window.startDate,
      endDate: window.endDate,
    };
  }
}
