import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { BadgesService } from '../badges/badges.service';
import { lockWatchedSeries } from '../watched/watched-lock';
import type {
  MyVerdictResponse,
  SaveVerdictResponse,
  VerdictStatsResponse,
} from './verdicts.types';
import {
  computeWorthScore,
  recomputeSeriesWorthScore,
} from '../worth-score/worth-score';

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

    // Watched check + upsert under the watched-row lock, so a
    // concurrent unwatch cannot slip between them and leave an
    // orphan verdict (see watched-lock.ts).
    const verdict = await this.prisma.$transaction(async (tx) => {
      if (!(await lockWatchedSeries(tx, userId, seriesId))) {
        throw new ForbiddenException(
          'Mark the series as watched before scoring it',
        );
      }

      return tx.seriesVerdict.upsert({
        where: {
          userId_seriesId: { userId, seriesId },
        },
        create: { userId, seriesId, score },
        update: { score },
        select: { score: true },
      });
    });

    // Site votes blend into the stored worth score (cards + rating
    // sort read the stored value, so it must move with every vote).
    await recomputeSeriesWorthScore(this.prisma, seriesId);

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

    await recomputeSeriesWorthScore(this.prisma, seriesId);

    return { success: true };
  }

  async stats(tmdbId: number): Promise<VerdictStatsResponse> {
    const series = await this.prisma.series.findUnique({
      where: { tmdbId },
      select: {
        id: true,
        imdbRating: true,
        imdbVotes: true,
        voteAverage: true,
        voteCount: true,
      },
    });

    if (!series) {
      throw new NotFoundException('Series not found');
    }

    const result = await this.prisma.seriesVerdict.aggregate({
      where: { seriesId: series.id },
      _avg: { score: true },
      _count: { _all: true },
    });

    const count = result._count._all;
    const rawAverage = result._avg.score;
    const worth = computeWorthScore({
      imdb: { rating: series.imdbRating, votes: series.imdbVotes },
      tmdb: { rating: series.voteAverage, votes: series.voteCount },
      userAverage: rawAverage,
      userCount: count,
    });
    const round1 = (value: number | null): number | null =>
      value === null ? null : Number(value.toFixed(1));

    return {
      score: round1(worth.score),
      externalScore: round1(worth.externalScore),
      sources: worth.sources,
      imdbRating: series.imdbRating,
      imdbVotes: series.imdbVotes,
      tmdbRating: series.voteAverage,
      tmdbVotes: series.voteCount,
      average: round1(rawAverage),
      count,
    };
  }
}
