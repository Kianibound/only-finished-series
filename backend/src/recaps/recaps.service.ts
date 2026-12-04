import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { BadgesService } from '../badges/badges.service';
import {
  isPeriodComplete,
  latestCompletedPeriods,
  parsePeriodKey,
  periodLabel,
  periodRange,
} from './recap-time';
import type { RecapPeriodType } from './recap-time';
import type {
  RecapGenreStat,
  RecapLongestSeries,
  RecapPeriodsResponse,
  RecapResponse,
  RecapStats,
} from './recaps.types';

const WATCHED_SERIES_SELECT = {
  series: {
    select: {
      tmdbId: true,
      title: true,
      episodeCount: true,
      episodeRuntime: true,
      genres: { select: { name: true, slug: true } },
      networks: { select: { name: true, slug: true } },
    },
  },
} satisfies Prisma.WatchedSeriesSelect;

const RECAP_SELECT = {
  periodType: true,
  periodKey: true,
  stats: true,
  createdAt: true,
} satisfies Prisma.RecapSelect;

interface RecapRow {
  periodType: RecapPeriodType;
  periodKey: string;
  stats: unknown;
  createdAt: Date;
}

interface Bucket {
  name: string;
  slug: string;
  minutes: number;
  count: number;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function leader(map: Map<string, Bucket>): RecapGenreStat | null {
  const buckets = [...map.values()].sort(
    (a, b) =>
      b.minutes - a.minutes ||
      b.count - a.count ||
      a.name.localeCompare(b.name),
  );

  return buckets[0] ?? null;
}

@Injectable()
export class RecapsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly badges?: BadgesService,
  ) {}

  listPeriods(now: Date = new Date()): RecapPeriodsResponse {
    return { periods: latestCompletedPeriods(now) };
  }

  async getRecap(
    userId: number,
    key: string,
    now: Date = new Date(),
  ): Promise<RecapResponse> {
    const parsed = parsePeriodKey(key);

    if (!parsed) {
      throw new BadRequestException('Invalid recap period');
    }

    if (!isPeriodComplete(parsed.periodType, key, now)) {
      throw new BadRequestException('That period is not finished yet');
    }

    const existing = await this.prisma.recap.findUnique({
      where: {
        userId_periodType_periodKey: {
          userId,
          periodType: parsed.periodType,
          periodKey: key,
        },
      },
      select: RECAP_SELECT,
    });

    if (existing) {
      return this.toResponse(existing);
    }

    const stats = await this.buildStats(userId, parsed.periodType, key);

    if (!stats) {
      return {
        periodType: parsed.periodType,
        periodKey: key,
        label: periodLabel(parsed.periodType, key),
        empty: true,
        stats: null,
        builtAt: null,
      };
    }

    try {
      const created = await this.prisma.recap.create({
        data: {
          userId,
          periodType: parsed.periodType,
          periodKey: key,
          stats: stats as unknown as Prisma.InputJsonValue,
        },
        select: RECAP_SELECT,
      });

      return this.toResponse(created);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const winner = await this.prisma.recap.findUnique({
          where: {
            userId_periodType_periodKey: {
              userId,
              periodType: parsed.periodType,
              periodKey: key,
            },
          },
          select: RECAP_SELECT,
        });

        if (winner) {
          return this.toResponse(winner);
        }
      }

      throw error;
    }
  }

  async recordShare(
    userId: number,
    key: string,
    network: string,
  ): Promise<{ recorded: true }> {
    const parsed = parsePeriodKey(key);

    if (!parsed) {
      throw new BadRequestException('Invalid recap period');
    }

    const recap = await this.prisma.recap.findUnique({
      where: {
        userId_periodType_periodKey: {
          userId,
          periodType: parsed.periodType,
          periodKey: key,
        },
      },
      select: { id: true },
    });

    if (!recap) {
      throw new ConflictException('Recap has not been built yet');
    }

    await this.prisma.shareEvent.create({
      data: { userId, kind: network },
    });

    try {
      await this.badges?.recheckShares(userId);
    } catch {
      // Badge awards never block the share result.
    }

    return { recorded: true };
  }

  private async buildStats(
    userId: number,
    periodType: RecapPeriodType,
    key: string,
  ): Promise<RecapStats | null> {
    const { start, end } = periodRange(periodType, key);
    const items = await this.prisma.watchedSeries.findMany({
      where: {
        userId,
        fresh: true,
        watchedAt: { gte: start, lt: end },
      },
      select: WATCHED_SERIES_SELECT,
    });

    if (items.length === 0) {
      return null;
    }

    let totalMinutes = 0;
    const genres = new Map<string, Bucket>();
    const networks = new Map<string, Bucket>();
    let longest: RecapLongestSeries | null = null;

    for (const item of items) {
      const series = item.series;
      const minutes =
        series.episodeRuntime && series.episodeRuntime > 0
          ? series.episodeCount * series.episodeRuntime
          : 0;

      totalMinutes += minutes;

      for (const genre of series.genres) {
        const bucket = genres.get(genre.slug) ?? {
          name: genre.name,
          slug: genre.slug,
          minutes: 0,
          count: 0,
        };
        bucket.minutes += minutes;
        bucket.count += 1;
        genres.set(genre.slug, bucket);
      }

      for (const network of series.networks) {
        const bucket = networks.get(network.slug) ?? {
          name: network.name,
          slug: network.slug,
          minutes: 0,
          count: 0,
        };
        bucket.minutes += minutes;
        bucket.count += 1;
        networks.set(network.slug, bucket);
      }

      const candidate: RecapLongestSeries = {
        tmdbId: series.tmdbId,
        title: series.title,
        minutes,
        episodeCount: series.episodeCount,
      };

      if (
        !longest ||
        candidate.minutes > longest.minutes ||
        (candidate.minutes === longest.minutes &&
          candidate.episodeCount > longest.episodeCount) ||
        (candidate.minutes === longest.minutes &&
          candidate.episodeCount === longest.episodeCount &&
          candidate.title.localeCompare(longest.title) < 0)
      ) {
        longest = candidate;
      }
    }

    return {
      seriesCount: items.length,
      totalMinutes,
      favouriteGenre: leader(genres),
      topNetwork: leader(networks),
      longestSeries: longest,
    };
  }

  private toResponse(row: RecapRow): RecapResponse {
    return {
      periodType: row.periodType,
      periodKey: row.periodKey,
      label: periodLabel(row.periodType, row.periodKey),
      empty: false,
      stats: row.stats as RecapStats,
      builtAt: row.createdAt.toISOString(),
    };
  }
}
