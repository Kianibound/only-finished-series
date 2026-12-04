import { ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { WatchedService } from './watched.service';

describe('WatchedService', () => {
  const seriesFindUnique = vi.fn();
  const watchedCreate = vi.fn();
  const watchedFindMany = vi.fn();
  const watchedCount = vi.fn();
  const watchedDeleteMany = vi.fn();
  const watchedUpdateMany = vi.fn();
  const verdictDeleteMany = vi.fn();
  const transaction = vi.fn(async (operations: unknown[]) =>
    Promise.all(operations),
  );

  const prisma = {
    $transaction: transaction,
    series: {
      findUnique: seriesFindUnique,
    },
    watchedSeries: {
      create: watchedCreate,
      findMany: watchedFindMany,
      count: watchedCount,
      deleteMany: watchedDeleteMany,
      updateMany: watchedUpdateMany,
    },
    seriesVerdict: {
      deleteMany: verdictDeleteMany,
    },
  } as unknown as PrismaService;

  const service = new WatchedService(prisma);

  it('marks a series by tmdbId using the internal series id', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    watchedCreate.mockResolvedValue({});

    const result = await service.add(7, 1396);

    expect(seriesFindUnique).toHaveBeenCalledWith({
      where: { tmdbId: 1396 },
      select: { id: true },
    });
    expect(watchedCreate).toHaveBeenCalledWith({
      data: { userId: 7, seriesId: 42, fresh: true },
    });
    expect(result).toEqual({ tmdbId: 1396 });
  });

  it('stores an explicit watched-before flag', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    watchedCreate.mockResolvedValue({});

    await service.add(7, 1396, false);

    expect(watchedCreate).toHaveBeenCalledWith({
      data: { userId: 7, seriesId: 42, fresh: false },
    });
  });

  it('returns 409 when the series is already watched', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    watchedCreate.mockRejectedValue({ code: 'P2002' });

    await expect(service.add(7, 1396)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('returns 404 when marking a series that does not exist', async () => {
    seriesFindUnique.mockResolvedValue(null);

    await expect(service.add(7, 999999)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lists the caller watched flags and total', async () => {
    watchedFindMany.mockResolvedValue([
      { series: { tmdbId: 1396 }, fresh: true },
      { series: { tmdbId: 1668 }, fresh: null },
      { series: { tmdbId: 1399 }, fresh: false },
    ]);
    watchedCount.mockResolvedValue(3);
    const result = await service.list(7);

    expect(watchedFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 7 },
        orderBy: [{ watchedAt: 'desc' }, { id: 'desc' }],
      }),
    );
    expect(watchedCount).toHaveBeenCalledWith({ where: { userId: 7 } });
    expect(result).toEqual({
      items: [
        { tmdbId: 1396, fresh: true },
        { tmdbId: 1668, fresh: null },
        { tmdbId: 1399, fresh: false },
      ],
      total: 3,
    });
  });

  it('lists watched series with fresh flags and clamped pagination', async () => {
    watchedFindMany.mockResolvedValue([
      {
        fresh: true,
        series: { tmdbId: 1418, title: 'The Big Bang Theory' },
      },
    ]);
    watchedCount.mockResolvedValue(1);

    const result = await service.listSeries(7, { page: 2, limit: 100 });

    expect(watchedFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 7 },
        orderBy: [{ watchedAt: 'desc' }, { id: 'desc' }],
        skip: 50,
        take: 50,
      }),
    );
    expect(watchedCount).toHaveBeenCalledWith({ where: { userId: 7 } });
    expect(result).toMatchObject({
      items: [{ tmdbId: 1418, title: 'The Big Bang Theory', fresh: true }],
      total: 1,
      page: 2,
      limit: 50,
      totalPages: 1,
    });
  });

  it('removes only the caller own mark and its verdict', async () => {
    verdictDeleteMany.mockResolvedValue({ count: 1 });
    watchedDeleteMany.mockResolvedValue({ count: 1 });

    const result = await service.remove(7, 1396);

    expect(verdictDeleteMany).toHaveBeenCalledWith({
      where: {
        userId: 7,
        series: { is: { tmdbId: 1396 } },
      },
    });
    expect(watchedDeleteMany).toHaveBeenCalledWith({
      where: {
        userId: 7,
        series: { is: { tmdbId: 1396 } },
      },
    });
    expect(result).toEqual({ success: true });
  });

  it('returns 404 when removing a series not marked as watched', async () => {
    verdictDeleteMany.mockResolvedValue({ count: 0 });
    watchedDeleteMany.mockResolvedValue({ count: 0 });

    await expect(service.remove(7, 1396)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('updates the fresh flag for the caller own mark', async () => {
    watchedUpdateMany.mockResolvedValue({ count: 1 });

    const result = await service.setFresh(7, 1396, false);

    expect(watchedUpdateMany).toHaveBeenCalledWith({
      where: {
        userId: 7,
        series: { is: { tmdbId: 1396 } },
      },
      data: { fresh: false },
    });
    expect(result).toEqual({ success: true });
  });

  it('returns 404 when editing a series not marked as watched', async () => {
    watchedUpdateMany.mockResolvedValue({ count: 0 });

    await expect(service.setFresh(7, 1396, true)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('counts every watched series but sums minutes only for known runtimes', async () => {
    watchedFindMany.mockResolvedValue([
      { series: { episodeCount: 62, episodeRuntime: 47 } },
      { series: { episodeCount: 10, episodeRuntime: null } },
      { series: { episodeCount: 8, episodeRuntime: 30 } },
    ]);

    const result = await service.stats(7);

    expect(watchedFindMany).toHaveBeenCalledWith({
      where: { userId: 7 },
      select: {
        series: {
          select: {
            episodeCount: true,
            episodeRuntime: true,
          },
        },
      },
    });
    expect(result).toEqual({
      watchedCount: 3,
      totalMinutes: 62 * 47 + 8 * 30,
    });
  });

  it('returns zero stats when nothing is watched', async () => {
    watchedFindMany.mockResolvedValue([]);

    await expect(service.stats(7)).resolves.toEqual({
      watchedCount: 0,
      totalMinutes: 0,
    });
  });

  it('groups fresh marks into Tehran days for the activity heatmap', async () => {
    watchedFindMany.mockResolvedValue([
      {
        watchedAt: new Date('2026-12-03T21:00:00.000Z'),
        series: { tmdbId: 1, title: 'Late Night', originalTitle: 'Late Night' },
      },
      {
        watchedAt: new Date('2026-12-04T10:00:00.000Z'),
        series: {
          tmdbId: 2,
          title: 'Breaking Bad',
          originalTitle: 'Breaking Bad',
        },
      },
      {
        watchedAt: new Date('2026-12-04T11:30:00.000Z'),
        series: { tmdbId: 3, title: 'Chernobyl', originalTitle: 'Chernobyl' },
      },
    ]);

    const result = await service.activity(
      7,
      new Date('2026-12-04T15:00:00.000Z'),
    );

    expect(watchedFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: 7, fresh: true }),
      }),
    );
    expect(result.days).toEqual([
      {
        date: '2026-12-04',
        count: 3,
        series: [
          { tmdbId: 1, title: 'Late Night', originalTitle: 'Late Night' },
          { tmdbId: 2, title: 'Breaking Bad', originalTitle: 'Breaking Bad' },
          { tmdbId: 3, title: 'Chernobyl', originalTitle: 'Chernobyl' },
        ],
      },
    ]);
    expect(result.total).toBe(3);
    expect(result.endDate).toBe('2026-12-04');
    expect(result.startDate).toBe('2025-11-30');
  });

  it('returns an empty activity grid for a new user', async () => {
    watchedFindMany.mockResolvedValue([]);

    const result = await service.activity(
      7,
      new Date('2026-12-04T15:00:00.000Z'),
    );

    expect(result.days).toEqual([]);
    expect(result.total).toBe(0);
    expect(result.startDate).toBe('2025-11-30');
    expect(result.endDate).toBe('2026-12-04');
  });

  it('only queries fresh marks inside the 12-month window', async () => {
    watchedFindMany.mockResolvedValue([]);

    await service.activity(7, new Date('2026-12-04T15:00:00.000Z'));

    const call = watchedFindMany.mock.calls.at(-1)?.[0] as {
      where: {
        fresh: boolean;
        watchedAt: { gte: Date; lt: Date };
      };
    };

    expect(call.where.fresh).toBe(true);
    expect(call.where.watchedAt.gte.toISOString()).toBe(
      '2025-11-29T20:30:00.000Z',
    );
    expect(call.where.watchedAt.lt.toISOString()).toBe(
      '2026-12-04T20:30:00.000Z',
    );
  });
});
