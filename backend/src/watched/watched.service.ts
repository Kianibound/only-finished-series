import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import type {
  AddWatchedResponse,
  WatchedListResponse,
  WatchedStatsResponse,
} from './watched.types';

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
  constructor(private readonly prisma: PrismaService) {}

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
}
