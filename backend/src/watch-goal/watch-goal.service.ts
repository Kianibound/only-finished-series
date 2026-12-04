import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { tehranYear, yearRange } from './goal-time';
import type {
  WatchGoalHistoryItem,
  WatchGoalProgress,
} from './watch-goal.types';

@Injectable()
export class WatchGoalService {
  constructor(private readonly prisma: PrismaService) {}

  async get(
    userId: number,
    now: Date = new Date(),
  ): Promise<WatchGoalProgress> {
    const year = tehranYear(now);
    const [goal, progress] = await Promise.all([
      this.prisma.watchGoal.findUnique({
        where: { userId_year: { userId, year } },
        select: { target: true },
      }),
      this.countProgress(userId, year),
    ]);

    return this.toProgress(year, goal?.target ?? null, progress);
  }

  async set(
    userId: number,
    target: number,
    now: Date = new Date(),
  ): Promise<WatchGoalProgress> {
    const year = tehranYear(now);

    await this.prisma.watchGoal.upsert({
      where: { userId_year: { userId, year } },
      create: { userId, year, target },
      update: { target },
      select: { id: true },
    });

    return this.toProgress(
      year,
      target,
      await this.countProgress(userId, year),
    );
  }

  async clear(
    userId: number,
    now: Date = new Date(),
  ): Promise<{ cleared: true }> {
    const year = tehranYear(now);

    await this.prisma.watchGoal.deleteMany({ where: { userId, year } });

    return { cleared: true };
  }

  async history(userId: number): Promise<WatchGoalHistoryItem[]> {
    const goals = await this.prisma.watchGoal.findMany({
      where: { userId },
      orderBy: { year: 'desc' },
      select: { year: true, target: true },
    });

    const items: WatchGoalHistoryItem[] = [];

    for (const goal of goals) {
      const progress = await this.countProgress(userId, goal.year);
      items.push({
        year: goal.year,
        target: goal.target,
        progress,
        completed: progress >= goal.target,
      });
    }

    return items;
  }

  private countProgress(userId: number, year: number): Promise<number> {
    const { start, end } = yearRange(year);

    return this.prisma.watchedSeries.count({
      where: {
        userId,
        watchedAt: { gte: start, lt: end },
      },
    });
  }

  private toProgress(
    year: number,
    target: number | null,
    progress: number,
  ): WatchGoalProgress {
    return {
      year,
      target,
      progress,
      percent:
        target === null
          ? 0
          : Math.min(100, Math.round((progress / target) * 100)),
      completed: target !== null && progress >= target,
    };
  }
}
