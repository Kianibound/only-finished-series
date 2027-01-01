import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { BadgesService } from '../badges/badges.service';
import { recomputeSeriesWorthScore } from '../worth-score/worth-score';
import { activityWindow, tehranDayKey } from './activity-time';
import type { ListWatchedSeriesQueryDto } from './dto/list-watched-series-query.dto';
import type { MarkWatchedDto } from './dto/mark-watched.dto';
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

/** Newest watch first; dateless "watched before" marks go last. */
const WATCHED_ORDER = [
  { watchedAt: { sort: 'desc', nulls: 'last' } },
  { id: 'desc' },
] as const;

/** Clock-skew allowance for a client-sent "just watched" timestamp. */
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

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
    dto: MarkWatchedDto = {},
  ): Promise<AddWatchedResponse> {
    const { fresh, watchedAt } = this.resolveWatchMoment(dto);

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
          watchedAt,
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

    return {
      tmdbId,
      fresh,
      watchedAt: watchedAt?.toISOString() ?? null,
    };
  }

  /**
   * Keeps fresh and watchedAt in sync — the invariant every date-based
   * feature relies on: fresh = true always has a date (recap, activity
   * heatmap and watch goal count it), fresh = false never does (it still
   * counts as watched for stats, badges and the profile list).
   */
  private resolveWatchMoment(dto: MarkWatchedDto): {
    fresh: boolean;
    watchedAt: Date | null;
  } {
    if (dto.watchedAt !== undefined) {
      const watchedAt = dto.watchedAt === null ? null : new Date(dto.watchedAt);

      if (watchedAt !== null && Number.isNaN(watchedAt.getTime())) {
        throw new BadRequestException('Invalid watchedAt timestamp');
      }

      if (
        watchedAt !== null &&
        watchedAt.getTime() > Date.now() + MAX_FUTURE_SKEW_MS
      ) {
        throw new BadRequestException('watchedAt cannot be in the future');
      }

      const fresh = watchedAt !== null;

      if (dto.fresh !== undefined && dto.fresh !== fresh) {
        throw new BadRequestException(
          'fresh and watchedAt disagree: send a timestamp for "just watched" or null for "watched before"',
        );
      }

      return { fresh, watchedAt };
    }

    // Legacy clients send only the fresh flag (or nothing = just watched).
    const fresh = dto.fresh ?? true;
    return { fresh, watchedAt: fresh ? new Date() : null };
  }

  async list(userId: number): Promise<WatchedListResponse> {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.watchedSeries.findMany({
        where: { userId },
        orderBy: [...WATCHED_ORDER],
        select: {
          fresh: true,
          watchedAt: true,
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
        watchedAt: item.watchedAt?.toISOString() ?? null,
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
        orderBy: [...WATCHED_ORDER],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          fresh: true,
          watchedAt: true,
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
      items: items.map((item) => ({
        ...item.series,
        fresh: item.fresh,
        watchedAt: item.watchedAt?.toISOString() ?? null,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async remove(userId: number, tmdbId: number): Promise<{ success: true }> {
    // One transaction for mark + verdict + ending vote (both are
    // watched-only, so unwatching removes them together). The mark
    // is deleted first and a missing mark throws inside the
    // transaction, rolling everything back — a 404 unwatch must not
    // silently delete a verdict/vote on its way out. This is the
    // only unwatch path: detail, profile panel and cards all call
    // DELETE /watched/:tmdbId.
    await this.prisma.$transaction(async (tx) => {
      const where = {
        userId,
        series: {
          is: { tmdbId },
        },
      };

      const result = await tx.watchedSeries.deleteMany({ where });

      if (result.count === 0) {
        throw new NotFoundException('Watched series not found');
      }

      await tx.seriesVerdict.deleteMany({ where });
      await tx.endingVote.deleteMany({ where });
    });

    // Unwatching deletes the verdict too, so the stored worth score
    // must drop that site vote from its blend.
    const series = await this.prisma.series.findUnique({
      where: { tmdbId },
      select: { id: true },
    });

    if (series) {
      await recomputeSeriesWorthScore(this.prisma, series.id);
    }

    return { success: true };
  }

  async setFresh(
    userId: number,
    tmdbId: number,
    fresh: boolean,
    watchedAt?: string | null,
  ): Promise<{ success: true }> {
    // A client may send the watch moment with the flag; it must
    // agree with it, same invariant as marking watched.
    if (watchedAt !== undefined && (watchedAt !== null) !== fresh) {
      throw new BadRequestException(
        'fresh and watchedAt disagree: send a timestamp for "just watched" or null for "watched before"',
      );
    }

    const existing = await this.prisma.watchedSeries.findFirst({
      where: {
        userId,
        series: {
          is: { tmdbId },
        },
      },
      select: { id: true, watchedAt: true },
    });

    if (!existing) {
      throw new NotFoundException('Watched series not found');
    }

    // Flipping to "watched before" drops the date; flipping back to "just
    // watched" stamps now unless a real watch date is already stored.
    await this.prisma.watchedSeries.update({
      where: { id: existing.id },
      data: fresh
        ? {
            fresh,
            watchedAt: watchedAt
              ? new Date(watchedAt)
              : (existing.watchedAt ?? new Date()),
          }
        : { fresh, watchedAt: null },
    });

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

    // The range filter already excludes dateless marks; the null check
    // keeps that guarantee explicit now that watchedAt is nullable.
    const datedItems = items.filter(
      (item): item is typeof item & { watchedAt: Date } =>
        item.watchedAt !== null,
    );

    for (const item of datedItems) {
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
      total: datedItems.length,
      startDate: window.startDate,
      endDate: window.endDate,
    };
  }
}
