import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import * as argon2 from 'argon2';
import type { Prisma } from '../generated/prisma/client';
import { BadgesService } from '../badges/badges.service';
import { DatabaseModule } from '../database/database.module';
import { PrismaService } from '../database/prisma.service';
import { DailyPickService } from '../picks/daily-pick.service';
import { tehranDayKey } from '../picks/daily-pick-time';
import { RecapsService } from '../recaps/recaps.service';
import { latestCompletedPeriods } from '../recaps/recap-time';
import { STARTER_AVATARS } from '../users/avatar.constants';
import { UsersService } from '../users/users.service';
import { WatchGoalService } from '../watch-goal/watch-goal.service';
import { yearRange } from '../watch-goal/goal-time';

/**
 * Dev-only demo-data seed (ticket 79).
 *
 * Creates one rich demo user for manual testing. Re-runs delete only that
 * user (cascade) and rebuild it from scratch. The Series library is read-only.
 */

const DEMO_EMAIL = 'demo@onlyfinishedseries.local';
const DEMO_PASSWORD = 'Demo1234!';
const DEMO_NAME = 'Demo User';

const DAY_MS = 24 * 60 * 60 * 1000;
const WATCHED_COUNT = 130;
const WATCHLIST_COUNT = 50;
const VERDICT_COUNT = 80;
const COMMENT_COUNT = 8;

/** Same table as POINTS_BY_TURN in puzzles.service.ts (ticket 72). */
const POINTS_BY_TURN = [100, 80, 60, 40, 20] as const;

const COMMENT_BODIES = [
  'That finale stuck with me for days. The build-up was worth it.',
  'Rewatched the whole thing this year — even better the second time.',
  'The middle season drags a little, but the ending makes up for it.',
  'Great characters, and it actually sticks the landing.',
  'A comfort watch. I keep coming back to it every winter.',
  'The soundtrack does a lot of heavy lifting here.',
  'Not perfect, but the last three episodes are excellent.',
  'Finished it in one weekend. No regrets.',
];

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), DatabaseModule],
  providers: [
    UsersService,
    WatchGoalService,
    RecapsService,
    DailyPickService,
    BadgesService,
  ],
})
class SeedDemoModule {}

function randomBetween(from: Date, to: Date): Date {
  return new Date(
    from.getTime() + Math.random() * (to.getTime() - from.getTime()),
  );
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];

  for (let index = copy.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[target]] = [copy[target], copy[index]];
  }

  return copy;
}

function watchedDate(now: Date): Date {
  const roll = Math.random();

  if (roll < 0.4) {
    return randomBetween(new Date(now.getTime() - 90 * DAY_MS), now);
  }

  if (roll < 0.75) {
    return randomBetween(
      new Date(now.getTime() - 365 * DAY_MS),
      new Date(now.getTime() - 90 * DAY_MS),
    );
  }

  return randomBetween(
    new Date(now.getTime() - 3 * 365 * DAY_MS),
    new Date(now.getTime() - 365 * DAY_MS),
  );
}

function isFreshMark(watchedAt: Date, now: Date): boolean {
  if (watchedAt.getTime() >= now.getTime() - 60 * DAY_MS) {
    return true;
  }

  return Math.random() < 0.3;
}

async function main(): Promise<void> {
  const logger = new Logger('SeedDemoUser');

  if (process.env.NODE_ENV === 'production') {
    logger.error(
      'seed:demo is a local dev tool and must never run against production.',
    );
    process.exitCode = 1;
    return;
  }

  const app = await NestFactory.createApplicationContext(SeedDemoModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const prisma = app.get(PrismaService);
    const users = app.get(UsersService);
    const goals = app.get(WatchGoalService);
    const recaps = app.get(RecapsService);
    const picks = app.get(DailyPickService);
    const badges = app.get(BadgesService);
    const now = new Date();
    const memberSince = new Date(now);
    memberSince.setUTCFullYear(memberSince.getUTCFullYear() - 3);

    const existing = await prisma.user.findUnique({
      where: { email: DEMO_EMAIL },
      select: { id: true },
    });
    if (existing) {
      logger.warn(
        `Demo user #${existing.id} already exists — deleting it and all of its rows (cascade) before reseeding.`,
      );
      await prisma.user.delete({ where: { id: existing.id } });
    }

    const passwordHash = await argon2.hash(DEMO_PASSWORD);
    const user = await users.create({
      email: DEMO_EMAIL,
      passwordHash,
      name: DEMO_NAME,
    });
    const demoId = user.id;
    const avatar = STARTER_AVATARS[demoId % STARTER_AVATARS.length];

    await users.setAvatar(demoId, 'starter', avatar);
    await prisma.user.update({
      where: { id: demoId },
      data: { createdAt: memberSince },
    });

    const library = await prisma.series.findMany({
      orderBy: [{ voteCount: 'desc' }, { id: 'asc' }],
      take: 900,
      select: { id: true },
    });

    if (library.length < WATCHED_COUNT + WATCHLIST_COUNT) {
      throw new Error(
        `Not enough series in the library (found ${library.length}); import some first.`,
      );
    }

    const watchedSeries = shuffle(library.slice(0, 450)).slice(
      0,
      WATCHED_COUNT,
    );
    const watchlistSeries = shuffle(library.slice(450)).slice(
      0,
      WATCHLIST_COUNT,
    );

    const watchedRows = watchedSeries.map((series) => {
      const watchedAt = watchedDate(now);

      return {
        userId: demoId,
        seriesId: series.id,
        watchedAt,
        fresh: isFreshMark(watchedAt, now),
      };
    });

    await prisma.watchedSeries.createMany({ data: watchedRows });

    await prisma.watchlistItem.createMany({
      data: watchlistSeries.map((series, index) => ({
        userId: demoId,
        seriesId: series.id,
        createdAt: new Date(
          now.getTime() - (index + 1) * 5 * DAY_MS - Math.random() * DAY_MS,
        ),
      })),
    });

    const verdictPicks = shuffle(watchedRows).slice(0, VERDICT_COUNT);

    await prisma.seriesVerdict.createMany({
      data: verdictPicks.map((row) => ({
        userId: demoId,
        seriesId: row.seriesId,
        score: 6 + Math.floor(Math.random() * 5),
        createdAt: row.watchedAt,
        updatedAt: row.watchedAt,
      })),
    });

    const commentPicks = shuffle(watchedRows).slice(0, COMMENT_COUNT);

    for (const [index, row] of commentPicks.entries()) {
      const createdAt = randomBetween(
        new Date(now.getTime() - 365 * DAY_MS),
        now,
      );

      await prisma.comment.create({
        data: {
          userId: demoId,
          seriesId: row.seriesId,
          body: COMMENT_BODIES[index % COMMENT_BODIES.length],
          createdAt,
        },
      });
    }

    await goals.set(demoId, 100);

    const pastYear = now.getUTCFullYear() - 1;
    const pastYearRange = yearRange(pastYear);
    const pastYearCount = watchedRows.filter(
      (row) =>
        row.watchedAt.getTime() >= pastYearRange.start.getTime() &&
        row.watchedAt.getTime() < pastYearRange.end.getTime(),
    ).length;

    await goals.set(
      demoId,
      Math.max(5, Math.floor(pastYearCount * 0.7)),
      new Date(Date.UTC(pastYear, 5, 15, 12)),
    );

    await picks.draw(demoId, {}, now);
    await picks.accept(demoId, now);

    for (let offset = 1; offset <= 5; offset += 1) {
      const day = new Date(now.getTime() - offset * DAY_MS);
      const series = watchlistSeries[offset % watchlistSeries.length];

      await prisma.dailyPick.create({
        data: {
          userId: demoId,
          dayKey: tehranDayKey(day),
          seriesId: series.id,
          previousSeriesId:
            offset === 2
              ? watchlistSeries[(offset + 1) % watchlistSeries.length].id
              : null,
          acceptedAt: offset === 3 ? null : day,
          createdAt: day,
          updatedAt: day,
        },
      });
    }

    const periods = latestCompletedPeriods(now);
    const recapPeriods = [
      periods.find((period) => period.periodType === 'MONTHLY'),
      periods.find((period) => period.periodType === 'YEARLY'),
    ].filter((period) => period !== undefined);

    for (const period of recapPeriods) {
      await recaps.getRecap(demoId, period.periodKey);
    }

    const shareKinds = ['x', 'telegram', 'whatsapp', 'instagram', 'x'];

    await prisma.shareEvent.createMany({
      data: shareKinds.map((kind, index) => ({
        userId: demoId,
        kind,
        createdAt: new Date(
          now.getTime() - (index + 1) * 9 * DAY_MS - Math.random() * DAY_MS,
        ),
      })),
    });

    const pastPuzzles = await prisma.puzzle.findMany({
      where: { closesAt: { lt: now } },
      orderBy: { publishAt: 'desc' },
      take: 8,
      select: {
        id: true,
        publishAt: true,
        series: { select: { tmdbId: true, title: true } },
      },
    });

    for (const [index, puzzle] of pastPuzzles.entries()) {
      const turnsUsed = 1 + (index % 3);

      await prisma.puzzleAttempt.create({
        data: {
          puzzleId: puzzle.id,
          userId: demoId,
          turnsUsed,
          hintsOpened: Math.min(index % 3, turnsUsed - 1),
          solved: true,
          points: POINTS_BY_TURN[turnsUsed - 1] ?? 0,
          finishedAt: new Date(puzzle.publishAt.getTime() + 2 * 60 * 60 * 1000),
          guessLog: [
            {
              tmdbId: puzzle.series.tmdbId,
              title: puzzle.series.title,
              correct: true,
            },
          ] as unknown as Prisma.InputJsonValue,
        },
      });
    }

    await badges.awardAll(demoId);

    const [watchedTotal, watchlistTotal, commentTotal, badgeTotal] =
      await Promise.all([
        prisma.watchedSeries.count({ where: { userId: demoId } }),
        prisma.watchlistItem.count({ where: { userId: demoId } }),
        prisma.comment.count({ where: { userId: demoId } }),
        prisma.userBadge.count({ where: { userId: demoId } }),
      ]);

    logger.log('Demo user seeded.');
    logger.log(`  Email:    ${DEMO_EMAIL}`);
    logger.log(`  Password: ${DEMO_PASSWORD}`);
    logger.log(
      `  Watched ${watchedTotal} · watchlist ${watchlistTotal} · verdicts ${verdictPicks.length} · comments ${commentTotal} · badges ${badgeTotal} · puzzle attempts ${pastPuzzles.length} · recaps ${recapPeriods.length}`,
    );
    logger.log(`  Member since ${memberSince.toISOString().slice(0, 10)}`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('SeedDemoUser');
  logger.error(
    error instanceof Error ? error.message : 'Demo seed failed with an error',
  );
  process.exitCode = 1;
});
