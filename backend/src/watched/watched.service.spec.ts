import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { WatchedService } from './watched.service';

describe('WatchedService', () => {
  const seriesFindUnique = vi.fn();
  const watchedCreate = vi.fn();
  const watchedFindMany = vi.fn();
  const watchedCount = vi.fn();
  const watchedDeleteMany = vi.fn();
  const watchedFindFirst = vi.fn();
  const watchedUpdate = vi.fn();
  const verdictDeleteMany = vi.fn();
  const verdictAggregate = vi.fn();
  const endingVoteDeleteMany = vi.fn();
  const seriesUpdate = vi.fn();
  const transaction = vi.fn(
    async (
      operations: unknown[] | ((tx: typeof prisma) => Promise<unknown>),
    ) =>
      typeof operations === 'function'
        ? operations(prisma)
        : Promise.all(operations),
  );

  const prisma = {
    $transaction: transaction,
    series: {
      findUnique: seriesFindUnique,
      update: seriesUpdate,
    },
    watchedSeries: {
      create: watchedCreate,
      findMany: watchedFindMany,
      count: watchedCount,
      deleteMany: watchedDeleteMany,
      findFirst: watchedFindFirst,
      update: watchedUpdate,
    },
    seriesVerdict: {
      deleteMany: verdictDeleteMany,
      aggregate: verdictAggregate,
    },
    endingVote: {
      deleteMany: endingVoteDeleteMany,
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
      data: {
        userId: 7,
        seriesId: 42,
        fresh: true,
        watchedAt: expect.any(Date),
      },
    });
    expect(result.tmdbId).toBe(1396);
    expect(result.fresh).toBe(true);
    expect(result.watchedAt).toEqual(expect.any(String));
  });

  it('stores an explicit watched-before flag without a date', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    watchedCreate.mockResolvedValue({});

    const result = await service.add(7, 1396, { fresh: false });

    expect(watchedCreate).toHaveBeenCalledWith({
      data: { userId: 7, seriesId: 42, fresh: false, watchedAt: null },
    });
    expect(result).toEqual({ tmdbId: 1396, fresh: false, watchedAt: null });
  });

  it('accepts watchedAt null as watched before', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    watchedCreate.mockResolvedValue({});

    const result = await service.add(7, 1396, { watchedAt: null });

    expect(watchedCreate).toHaveBeenCalledWith({
      data: { userId: 7, seriesId: 42, fresh: false, watchedAt: null },
    });
    expect(result).toEqual({ tmdbId: 1396, fresh: false, watchedAt: null });
  });

  it('accepts a watchedAt timestamp as just watched', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    watchedCreate.mockResolvedValue({});
    const watchedAt = new Date(Date.now() - 60_000).toISOString();

    const result = await service.add(7, 1396, { watchedAt });

    expect(watchedCreate).toHaveBeenCalledWith({
      data: {
        userId: 7,
        seriesId: 42,
        fresh: true,
        watchedAt: new Date(watchedAt),
      },
    });
    expect(result).toEqual({ tmdbId: 1396, fresh: true, watchedAt });
  });

  it('rejects a fresh flag that contradicts watchedAt', async () => {
    await expect(
      service.add(7, 1396, { fresh: true, watchedAt: null }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.add(7, 1396, {
        fresh: false,
        watchedAt: new Date().toISOString(),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a watchedAt timestamp in the future', async () => {
    await expect(
      service.add(7, 1396, {
        watchedAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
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
      {
        series: { tmdbId: 1396 },
        fresh: true,
        watchedAt: new Date('2026-12-01T10:00:00.000Z'),
      },
      {
        series: { tmdbId: 1668 },
        fresh: null,
        watchedAt: new Date('2026-11-01T10:00:00.000Z'),
      },
      { series: { tmdbId: 1399 }, fresh: false, watchedAt: null },
    ]);
    watchedCount.mockResolvedValue(3);
    const result = await service.list(7);

    expect(watchedFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 7 },
        orderBy: [
          { watchedAt: { sort: 'desc', nulls: 'last' } },
          { id: 'desc' },
        ],
      }),
    );
    expect(watchedCount).toHaveBeenCalledWith({ where: { userId: 7 } });
    expect(result).toEqual({
      items: [
        {
          tmdbId: 1396,
          fresh: true,
          watchedAt: '2026-12-01T10:00:00.000Z',
        },
        {
          tmdbId: 1668,
          fresh: null,
          watchedAt: '2026-11-01T10:00:00.000Z',
        },
        { tmdbId: 1399, fresh: false, watchedAt: null },
      ],
      total: 3,
    });
  });

  it('lists watched series with fresh flags and clamped pagination', async () => {
    watchedFindMany.mockResolvedValue([
      {
        fresh: false,
        watchedAt: null,
        series: { tmdbId: 1418, title: 'The Big Bang Theory' },
      },
    ]);
    watchedCount.mockResolvedValue(1);

    const result = await service.listSeries(7, { page: 2, limit: 100 });

    expect(watchedFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 7 },
        orderBy: [
          { watchedAt: { sort: 'desc', nulls: 'last' } },
          { id: 'desc' },
        ],
        skip: 50,
        take: 50,
      }),
    );
    expect(watchedCount).toHaveBeenCalledWith({ where: { userId: 7 } });
    expect(result).toMatchObject({
      items: [
        {
          tmdbId: 1418,
          title: 'The Big Bang Theory',
          fresh: false,
          watchedAt: null,
        },
      ],
      total: 1,
      page: 2,
      limit: 50,
      totalPages: 1,
    });
  });

  it('removes only the caller own mark, its verdict and ending vote', async () => {
    verdictDeleteMany.mockResolvedValue({ count: 1 });
    endingVoteDeleteMany.mockResolvedValue({ count: 1 });
    watchedDeleteMany.mockResolvedValue({ count: 1 });
    // Worth-score recompute after the verdict deletion.
    seriesFindUnique.mockResolvedValue({
      id: 42,
      imdbRating: null,
      imdbVotes: null,
      voteAverage: 8.6,
      voteCount: 5000,
    });
    verdictAggregate.mockResolvedValue({
      _avg: { score: null },
      _count: { _all: 0 },
    });
    seriesUpdate.mockResolvedValue({});

    const result = await service.remove(7, 1396);

    expect(verdictDeleteMany).toHaveBeenCalledWith({
      where: {
        userId: 7,
        series: { is: { tmdbId: 1396 } },
      },
    });
    expect(endingVoteDeleteMany).toHaveBeenCalledWith({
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
    // Stored worth score recomputed without the deleted site vote.
    expect(seriesUpdate).toHaveBeenCalledWith({
      where: { id: 42 },
      data: {
        externalScore: expect.closeTo(8.52, 2),
        worthScore: expect.closeTo(8.52, 2),
      },
    });
  });

  it('returns 404 when removing a series not marked as watched', async () => {
    verdictDeleteMany.mockClear();
    endingVoteDeleteMany.mockClear();
    watchedDeleteMany.mockResolvedValue({ count: 0 });

    await expect(service.remove(7, 1396)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    // A failed unwatch has no side effects: verdict and ending vote
    // are only deleted after the mark itself is gone.
    expect(verdictDeleteMany).not.toHaveBeenCalled();
    expect(endingVoteDeleteMany).not.toHaveBeenCalled();
  });

  it('clears the date when flipping to watched before', async () => {
    watchedFindFirst.mockResolvedValue({
      id: 11,
      watchedAt: new Date('2026-12-01T10:00:00.000Z'),
    });
    watchedUpdate.mockResolvedValue({});

    const result = await service.setFresh(7, 1396, false);

    expect(watchedFindFirst).toHaveBeenCalledWith({
      where: {
        userId: 7,
        series: { is: { tmdbId: 1396 } },
      },
      select: { id: true, watchedAt: true },
    });
    expect(watchedUpdate).toHaveBeenCalledWith({
      where: { id: 11 },
      data: { fresh: false, watchedAt: null },
    });
    expect(result).toEqual({ success: true });
  });

  it('stamps now when flipping a dateless mark back to just watched', async () => {
    watchedFindFirst.mockResolvedValue({ id: 11, watchedAt: null });
    watchedUpdate.mockResolvedValue({});

    await service.setFresh(7, 1396, true);

    expect(watchedUpdate).toHaveBeenCalledWith({
      where: { id: 11 },
      data: { fresh: true, watchedAt: expect.any(Date) },
    });
  });

  it('keeps the stored date when flipping back to just watched', async () => {
    const watchedAt = new Date('2026-12-01T10:00:00.000Z');
    watchedFindFirst.mockResolvedValue({ id: 11, watchedAt });
    watchedUpdate.mockResolvedValue({});

    await service.setFresh(7, 1396, true);

    expect(watchedUpdate).toHaveBeenCalledWith({
      where: { id: 11 },
      data: { fresh: true, watchedAt },
    });
  });

  it('returns 404 when editing a series not marked as watched', async () => {
    watchedFindFirst.mockResolvedValue(null);

    await expect(service.setFresh(7, 1396, true)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('accepts watchedAt null with watched-before (legacy client payload)', async () => {
    watchedFindFirst.mockResolvedValue({
      id: 11,
      watchedAt: new Date('2026-12-01T10:00:00.000Z'),
    });
    watchedUpdate.mockResolvedValue({});

    await service.setFresh(7, 1396, false, null);

    expect(watchedUpdate).toHaveBeenCalledWith({
      where: { id: 11 },
      data: { fresh: false, watchedAt: null },
    });
  });

  it('rejects fresh/watchedAt disagreement without writing', async () => {
    watchedUpdate.mockClear();
    await expect(
      service.setFresh(7, 1396, false, '2027-01-01T12:00:00.000Z'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.setFresh(7, 1396, true, null)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(watchedUpdate).not.toHaveBeenCalled();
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

  it('excludes dateless watched-before marks from the activity grid', async () => {
    watchedFindMany.mockResolvedValue([
      {
        watchedAt: null,
        series: { tmdbId: 9, title: 'Old One', originalTitle: 'Old One' },
      },
      {
        watchedAt: new Date('2026-12-04T10:00:00.000Z'),
        series: {
          tmdbId: 2,
          title: 'Breaking Bad',
          originalTitle: 'Breaking Bad',
        },
      },
    ]);

    const result = await service.activity(
      7,
      new Date('2026-12-04T15:00:00.000Z'),
    );

    expect(result.total).toBe(1);
    expect(result.days).toEqual([
      {
        date: '2026-12-04',
        count: 1,
        series: [
          { tmdbId: 2, title: 'Breaking Bad', originalTitle: 'Breaking Bad' },
        ],
      },
    ]);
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
