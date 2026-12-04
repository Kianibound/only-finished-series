import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import {
  ALL_BADGES,
  CONTRIBUTOR_BADGES,
  MILESTONE_BADGES,
  badgeEarned,
  badgeProgress,
  type BadgeContext,
  type UserBadgeItem,
} from './badge-rules';

const WATCHED_SELECT = {
  series: {
    select: {
      type: true,
      originalLanguage: true,
      originCountry: true,
      firstAirYear: true,
      episodeCount: true,
      episodeRuntime: true,
      genres: { select: { slug: true } },
    },
  },
} satisfies Prisma.WatchedSeriesSelect;

type WatchedContext = Pick<
  BadgeContext,
  | 'watchedCount'
  | 'watchedHours'
  | 'genreCount'
  | 'anime'
  | 'miniseries'
  | 'nineties'
>;

@Injectable()
export class BadgesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: number): Promise<UserBadgeItem[]> {
    const context = await this.awardAll(userId);
    const earned = await this.prisma.userBadge.findMany({
      where: { userId },
      select: { badgeKey: true, earnedAt: true },
    });
    const earnedAt = new Map(
      earned.map((row) => [row.badgeKey, row.earnedAt.toISOString()]),
    );

    return ALL_BADGES.map((definition) => ({
      ...definition,
      progress: badgeProgress(definition, context),
      earnedAt: earnedAt.get(definition.key) ?? null,
    }));
  }

  /** Backfills/awards every badge the user currently qualifies for. */
  async awardAll(userId: number): Promise<BadgeContext> {
    const context = await this.collectContext(userId);
    await this.award(
      userId,
      ALL_BADGES.filter((definition) => badgeEarned(definition, context)).map(
        (definition) => definition.key,
      ),
    );

    return context;
  }

  async recheckWatched(userId: number): Promise<void> {
    const watched = await this.watchedContext(userId);
    const context: BadgeContext = {
      ...watched,
      comments: 0,
      watchlist: 0,
      scores: 0,
      puzzles: 0,
      shares: 0,
    };

    await this.award(
      userId,
      MILESTONE_BADGES.filter(
        (definition) =>
          definition.metric !== 'comments' &&
          definition.metric !== 'watchlist' &&
          badgeEarned(definition, context),
      ).map((definition) => definition.key),
    );
  }

  async recheckComments(userId: number): Promise<void> {
    const comments = await this.prisma.comment.count({ where: { userId } });
    const context = this.contextWith({ comments });

    await this.award(
      userId,
      ALL_BADGES.filter(
        (definition) =>
          (definition.key === 'first-comment' ||
            definition.family === 'comments') &&
          badgeEarned(definition, context),
      ).map((definition) => definition.key),
    );
  }

  async recheckWatchlist(userId: number): Promise<void> {
    const watchlist = await this.prisma.watchlistItem.count({
      where: { userId },
    });
    const context = this.contextWith({ watchlist });

    const firstWatchlist = MILESTONE_BADGES.find(
      (definition) => definition.key === 'first-watchlist',
    );

    if (
      firstWatchlist &&
      watchlist > 0 &&
      badgeEarned(firstWatchlist, context)
    ) {
      await this.award(userId, ['first-watchlist']);
    }
  }

  async recheckScores(userId: number): Promise<void> {
    const scores = await this.prisma.seriesVerdict.count({ where: { userId } });
    await this.awardTierFamily(userId, 'scores', this.contextWith({ scores }));
  }

  async recheckPuzzles(userId: number): Promise<void> {
    const puzzles = await this.prisma.puzzleAttempt.count({
      where: { userId, finishedAt: { not: null } },
    });
    await this.awardTierFamily(
      userId,
      'puzzles',
      this.contextWith({ puzzles }),
    );
  }

  async recheckShares(userId: number): Promise<void> {
    const shares = await this.prisma.shareEvent.count({ where: { userId } });
    await this.awardTierFamily(userId, 'shares', this.contextWith({ shares }));
  }

  private async awardTierFamily(
    userId: number,
    family: 'scores' | 'puzzles' | 'shares',
    context: BadgeContext,
  ): Promise<void> {
    await this.award(
      userId,
      CONTRIBUTOR_BADGES.filter(
        (definition) =>
          definition.family === family && badgeEarned(definition, context),
      ).map((definition) => definition.key),
    );
  }

  private async award(userId: number, badgeKeys: string[]): Promise<void> {
    if (badgeKeys.length === 0) {
      return;
    }

    await this.prisma.userBadge.createMany({
      data: badgeKeys.map((badgeKey) => ({ userId, badgeKey })),
      skipDuplicates: true,
    });
  }

  private async collectContext(userId: number): Promise<BadgeContext> {
    const [watched, comments, scores, puzzles, shares, watchlist] =
      await Promise.all([
        this.watchedContext(userId),
        this.prisma.comment.count({ where: { userId } }),
        this.prisma.seriesVerdict.count({ where: { userId } }),
        this.prisma.puzzleAttempt.count({
          where: { userId, finishedAt: { not: null } },
        }),
        this.prisma.shareEvent.count({ where: { userId } }),
        this.prisma.watchlistItem.count({ where: { userId } }),
      ]);

    return {
      ...watched,
      comments,
      scores,
      puzzles,
      shares,
      watchlist,
    };
  }

  private async watchedContext(userId: number): Promise<WatchedContext> {
    const items = await this.prisma.watchedSeries.findMany({
      where: { userId },
      select: WATCHED_SELECT,
    });

    let totalMinutes = 0;
    let anime = false;
    let miniseries = false;
    let nineties = false;
    const genres = new Set<string>();

    for (const item of items) {
      const series = item.series;

      if (series.episodeRuntime && series.episodeRuntime > 0) {
        totalMinutes += series.episodeCount * series.episodeRuntime;
      }

      for (const genre of series.genres) {
        genres.add(genre.slug);
      }

      if (
        series.genres.some((genre) => genre.slug === 'animation') &&
        (series.originalLanguage === 'ja' || series.originCountry === 'JP')
      ) {
        anime = true;
      }

      if (series.type === 'MINISERIES') {
        miniseries = true;
      }

      if (
        series.firstAirYear !== null &&
        series.firstAirYear >= 1990 &&
        series.firstAirYear <= 1999
      ) {
        nineties = true;
      }
    }

    return {
      watchedCount: items.length,
      watchedHours: Math.round(totalMinutes / 60),
      genreCount: genres.size,
      anime,
      miniseries,
      nineties,
    };
  }

  private contextWith(partial: Partial<BadgeContext>): BadgeContext {
    return {
      watchedCount: 0,
      watchedHours: 0,
      genreCount: 0,
      anime: false,
      miniseries: false,
      nineties: false,
      comments: 0,
      watchlist: 0,
      scores: 0,
      puzzles: 0,
      shares: 0,
      ...partial,
    };
  }
}
