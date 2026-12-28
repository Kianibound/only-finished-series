import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { tehranDayKey } from './daily-pick-time';
import type { DrawDailyPickDto } from './dto/daily-pick.dto';
import type { DailyPickResponse, DailyPickSeries } from './daily-pick.types';

const DAILY_PICK_SERIES_SELECT = {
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
  episodeRuntime: true,
  voteAverage: true,
  voteCount: true,
  worthScore: true,
  posterPath: true,
  backdropPath: true,
  genres: {
    select: { name: true, slug: true },
    orderBy: { name: 'asc' },
  },
} satisfies Prisma.SeriesSelect;

const DAILY_PICK_SELECT = {
  dayKey: true,
  previousSeriesId: true,
  acceptedAt: true,
  series: { select: DAILY_PICK_SERIES_SELECT },
  previousSeries: { select: DAILY_PICK_SERIES_SELECT },
} satisfies Prisma.DailyPickSelect;

interface DailyPickRow {
  dayKey: string;
  previousSeriesId: number | null;
  acceptedAt: Date | null;
  series: DailyPickSeries;
  previousSeries: DailyPickSeries | null;
}

type PickClient = Pick<PrismaService, 'watchlistItem'>;

interface DrawCandidate {
  seriesId: number;
  series: DailyPickSeries;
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
export class DailyPickService {
  constructor(private readonly prisma: PrismaService) {}

  async getToday(
    userId: number,
    now: Date = new Date(),
  ): Promise<DailyPickResponse> {
    const dayKey = tehranDayKey(now);
    const row = await this.prisma.dailyPick.findUnique({
      where: { userId_dayKey: { userId, dayKey } },
      select: DAILY_PICK_SELECT,
    });

    return this.toResponse(dayKey, row);
  }

  async draw(
    userId: number,
    dto: DrawDailyPickDto,
    now: Date = new Date(),
  ): Promise<DailyPickResponse> {
    const dayKey = tehranDayKey(now);
    const existing = await this.prisma.dailyPick.findUnique({
      where: { userId_dayKey: { userId, dayKey } },
      select: DAILY_PICK_SELECT,
    });

    if (existing) {
      return this.toResponse(dayKey, existing);
    }

    const watchlistCount = await this.prisma.watchlistItem.count({
      where: { userId },
    });

    if (watchlistCount === 0) {
      return this.emptyResponse(dayKey, 'empty-watchlist');
    }

    const candidate = await this.drawCandidate(this.prisma, userId, dto);

    if (!candidate) {
      return this.emptyResponse(dayKey, 'no-match');
    }

    try {
      const created = await this.prisma.dailyPick.create({
        data: {
          userId,
          dayKey,
          seriesId: candidate.seriesId,
        },
        select: DAILY_PICK_SELECT,
      });

      return this.toResponse(dayKey, created);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const winner = await this.prisma.dailyPick.findUnique({
          where: { userId_dayKey: { userId, dayKey } },
          select: DAILY_PICK_SELECT,
        });

        if (winner) {
          return this.toResponse(dayKey, winner);
        }
      }

      throw error;
    }
  }

  async reroll(
    userId: number,
    dto: DrawDailyPickDto,
    now: Date = new Date(),
  ): Promise<DailyPickResponse> {
    const dayKey = tehranDayKey(now);

    return this.prisma.$transaction(async (tx) => {
      const row = await tx.dailyPick.findUnique({
        where: { userId_dayKey: { userId, dayKey } },
        select: {
          id: true,
          seriesId: true,
          previousSeriesId: true,
        },
      });

      if (!row) {
        throw new ConflictException("Draw today's pick first");
      }

      if (row.previousSeriesId !== null) {
        const current = await tx.dailyPick.findUnique({
          where: { id: row.id },
          select: DAILY_PICK_SELECT,
        });

        return {
          ...this.toResponse(dayKey, current),
          reason: 'already-rerolled' as const,
        };
      }

      const candidate = await this.drawCandidate(tx, userId, dto, row.seriesId);

      if (!candidate) {
        const current = await tx.dailyPick.findUnique({
          where: { id: row.id },
          select: DAILY_PICK_SELECT,
        });

        return {
          ...this.toResponse(dayKey, current),
          reason: 'no-other-match' as const,
        };
      }

      const updated = await tx.dailyPick.updateMany({
        where: { id: row.id, previousSeriesId: null },
        data: {
          previousSeriesId: row.seriesId,
          seriesId: candidate.seriesId,
        },
      });

      const result = await tx.dailyPick.findUnique({
        where: { id: row.id },
        select: DAILY_PICK_SELECT,
      });

      if (updated.count === 0) {
        return {
          ...this.toResponse(dayKey, result),
          reason: 'already-rerolled' as const,
        };
      }

      return this.toResponse(dayKey, result);
    });
  }

  async accept(
    userId: number,
    now: Date = new Date(),
  ): Promise<DailyPickResponse> {
    const dayKey = tehranDayKey(now);
    const row = await this.prisma.dailyPick.findUnique({
      where: { userId_dayKey: { userId, dayKey } },
      select: { id: true },
    });

    if (!row) {
      throw new ConflictException("Draw today's pick first");
    }

    await this.prisma.dailyPick.updateMany({
      where: { id: row.id, acceptedAt: null },
      data: { acceptedAt: now },
    });

    const current = await this.prisma.dailyPick.findUnique({
      where: { id: row.id },
      select: DAILY_PICK_SELECT,
    });

    return this.toResponse(dayKey, current);
  }

  private async drawCandidate(
    client: PickClient,
    userId: number,
    dto: DrawDailyPickDto,
    excludeSeriesId?: number,
  ): Promise<DrawCandidate | null> {
    const items = await client.watchlistItem.findMany({
      where: {
        userId,
        ...(excludeSeriesId === undefined
          ? {}
          : { seriesId: { not: excludeSeriesId } }),
        series: {
          ...(dto.type ? { type: dto.type } : {}),
          ...(dto.genre === 'anime'
            ? {
                AND: [
                  { genres: { some: { slug: 'animation' } } },
                  { OR: [{ originalLanguage: 'ja' }, { originCountry: 'JP' }] },
                ],
              }
            : dto.genre
              ? { genres: { some: { slug: dto.genre } } }
              : {}),
          watchedBy: { none: { userId } },
        },
      },
      select: {
        seriesId: true,
        series: { select: DAILY_PICK_SERIES_SELECT },
      },
    });

    if (items.length === 0) {
      return null;
    }

    const picked = items[Math.floor(Math.random() * items.length)];

    return { seriesId: picked.seriesId, series: picked.series };
  }

  private toResponse(
    dayKey: string,
    row: DailyPickRow | null,
  ): DailyPickResponse {
    if (!row) {
      return this.emptyResponse(dayKey, null);
    }

    return {
      dayKey,
      series: row.series,
      previousSeries: row.previousSeries,
      rerolled: row.previousSeriesId !== null,
      accepted: row.acceptedAt !== null,
      reason: null,
    };
  }

  private emptyResponse(
    dayKey: string,
    reason: DailyPickResponse['reason'],
  ): DailyPickResponse {
    return {
      dayKey,
      series: null,
      previousSeries: null,
      rerolled: false,
      accepted: false,
      reason,
    };
  }
}
