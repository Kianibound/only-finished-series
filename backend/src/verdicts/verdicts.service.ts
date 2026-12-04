import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { BadgesService } from '../badges/badges.service';
import type {
  MyVerdictResponse,
  SaveVerdictResponse,
  VerdictStatsResponse,
} from './verdicts.types';

const MIN_COMMUNITY_SCORES = 10;

@Injectable()
export class VerdictsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly badges?: BadgesService,
  ) {}

  private async findSeriesId(tmdbId: number): Promise<number> {
    const series = await this.prisma.series.findUnique({
      where: { tmdbId },
      select: { id: true },
    });

    if (!series) {
      throw new NotFoundException('Series not found');
    }

    return series.id;
  }

  async save(
    userId: number,
    tmdbId: number,
    score: number,
  ): Promise<SaveVerdictResponse> {
    const seriesId = await this.findSeriesId(tmdbId);

    const watched = await this.prisma.watchedSeries.findUnique({
      where: {
        userId_seriesId: { userId, seriesId },
      },
      select: { id: true },
    });

    if (!watched) {
      throw new ForbiddenException(
        'Mark the series as watched before scoring it',
      );
    }

    const verdict = await this.prisma.seriesVerdict.upsert({
      where: {
        userId_seriesId: { userId, seriesId },
      },
      create: { userId, seriesId, score },
      update: { score },
      select: { score: true },
    });

    try {
      await this.badges?.recheckScores(userId);
    } catch {
      // Badge awards never block the verdict save.
    }

    return { score: verdict.score };
  }

  async getMine(userId: number, tmdbId: number): Promise<MyVerdictResponse> {
    const seriesId = await this.findSeriesId(tmdbId);

    const verdict = await this.prisma.seriesVerdict.findUnique({
      where: {
        userId_seriesId: { userId, seriesId },
      },
      select: { score: true },
    });

    return { score: verdict?.score ?? null };
  }

  async remove(userId: number, tmdbId: number): Promise<{ success: true }> {
    const seriesId = await this.findSeriesId(tmdbId);

    const result = await this.prisma.seriesVerdict.deleteMany({
      where: { userId, seriesId },
    });

    if (result.count === 0) {
      throw new NotFoundException('Verdict not found');
    }

    return { success: true };
  }

  async stats(tmdbId: number): Promise<VerdictStatsResponse> {
    const seriesId = await this.findSeriesId(tmdbId);

    const result = await this.prisma.seriesVerdict.aggregate({
      where: { seriesId },
      _avg: { score: true },
      _count: { _all: true },
    });

    const count = result._count._all;
    const rawAverage = result._avg.score;
    const average =
      count >= MIN_COMMUNITY_SCORES && rawAverage !== null
        ? Number(rawAverage.toFixed(1))
        : null;

    return { average, count };
  }
}
