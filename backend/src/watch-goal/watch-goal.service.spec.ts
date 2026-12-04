import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { yearRange } from './goal-time';
import { WatchGoalService } from './watch-goal.service';

const NOW = new Date('2026-06-15T10:00:00Z');

describe('WatchGoalService', () => {
  const goalFindUnique = vi.fn();
  const goalUpsert = vi.fn();
  const goalDeleteMany = vi.fn();
  const goalFindMany = vi.fn();
  const watchedCount = vi.fn();

  const prisma = {
    watchGoal: {
      findUnique: goalFindUnique,
      upsert: goalUpsert,
      deleteMany: goalDeleteMany,
      findMany: goalFindMany,
    },
    watchedSeries: { count: watchedCount },
  } as unknown as PrismaService;

  const service = new WatchGoalService(prisma);

  beforeEach(() => {
    vi.clearAllMocks();
    goalFindUnique.mockResolvedValue(null);
    goalUpsert.mockResolvedValue({ id: 1 });
    goalDeleteMany.mockResolvedValue({ count: 1 });
    goalFindMany.mockResolvedValue([]);
    watchedCount.mockResolvedValue(0);
  });

  it('returns no goal with the current year progress', async () => {
    watchedCount.mockResolvedValue(3);

    const result = await service.get(7, NOW);
    const range = yearRange(2026);

    expect(result).toEqual({
      year: 2026,
      target: null,
      progress: 3,
      percent: 0,
      completed: false,
    });
    expect(watchedCount).toHaveBeenCalledWith({
      where: {
        userId: 7,
        watchedAt: { gte: range.start, lt: range.end },
      },
    });
  });

  it('reports target, percentage and completion', async () => {
    goalFindUnique.mockResolvedValue({ target: 24 });
    watchedCount.mockResolvedValue(14);

    expect(await service.get(7, NOW)).toMatchObject({
      year: 2026,
      target: 24,
      progress: 14,
      percent: 58,
      completed: false,
    });
  });

  it('caps the percentage at 100 and marks the goal completed', async () => {
    goalFindUnique.mockResolvedValue({ target: 24 });
    watchedCount.mockResolvedValue(26);

    expect(await service.get(7, NOW)).toMatchObject({
      progress: 26,
      percent: 100,
      completed: true,
    });
  });

  it('sets the goal for the current Tehran year', async () => {
    watchedCount.mockResolvedValue(5);

    const result = await service.set(7, 30, NOW);

    expect(goalUpsert).toHaveBeenCalledWith({
      where: { userId_year: { userId: 7, year: 2026 } },
      create: { userId: 7, year: 2026, target: 30 },
      update: { target: 30 },
      select: { id: true },
    });
    expect(result).toMatchObject({
      year: 2026,
      target: 30,
      progress: 5,
      completed: false,
    });
  });

  it('changes the target without touching watched progress', async () => {
    watchedCount.mockResolvedValue(12);

    const result = await service.set(7, 12, NOW);

    expect(goalUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { target: 12 },
      }),
    );
    expect(result).toMatchObject({
      target: 12,
      progress: 12,
      completed: true,
    });
  });

  it('clears the current year goal idempotently', async () => {
    goalDeleteMany.mockResolvedValue({ count: 0 });

    await expect(service.clear(7, NOW)).resolves.toEqual({ cleared: true });
    expect(goalDeleteMany).toHaveBeenCalledWith({
      where: { userId: 7, year: 2026 },
    });
  });

  it('lists past goals with per-year progress', async () => {
    goalFindMany.mockResolvedValue([
      { year: 2026, target: 24 },
      { year: 2025, target: 20 },
    ]);
    watchedCount.mockResolvedValueOnce(24).mockResolvedValueOnce(11);

    const history = await service.history(7);

    expect(goalFindMany).toHaveBeenCalledWith({
      where: { userId: 7 },
      orderBy: { year: 'desc' },
      select: { year: true, target: true },
    });
    expect(history).toEqual([
      { year: 2026, target: 24, progress: 24, completed: true },
      { year: 2025, target: 20, progress: 11, completed: false },
    ]);
    expect(watchedCount).toHaveBeenNthCalledWith(2, {
      where: {
        userId: 7,
        watchedAt: {
          gte: yearRange(2025).start,
          lt: yearRange(2025).end,
        },
      },
    });
  });

  it('rolls to the new year at 00:00 Tehran', async () => {
    await service.get(7, new Date('2026-12-31T20:30:00Z'));

    expect(goalFindUnique).toHaveBeenCalledWith({
      where: { userId_year: { userId: 7, year: 2027 } },
      select: { target: true },
    });
  });
});
