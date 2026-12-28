import { ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { WatchlistService } from './watchlist.service';

describe('WatchlistService', () => {
  const seriesFindUnique = vi.fn();
  const watchlistCreate = vi.fn();
  const watchlistFindMany = vi.fn();
  const watchlistCount = vi.fn();
  const watchlistDeleteMany = vi.fn();
  const transaction = vi.fn(async (operations: unknown[]) =>
    Promise.all(operations),
  );

  const prisma = {
    $transaction: transaction,
    series: {
      findUnique: seriesFindUnique,
    },
    watchlistItem: {
      create: watchlistCreate,
      findMany: watchlistFindMany,
      count: watchlistCount,
      deleteMany: watchlistDeleteMany,
    },
  } as unknown as PrismaService;

  const service = new WatchlistService(prisma);

  it('adds a series by tmdbId using the internal series id', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    watchlistCreate.mockResolvedValue({});

    const result = await service.add(7, { seriesId: 1396 });

    expect(seriesFindUnique).toHaveBeenCalledWith({
      where: { tmdbId: 1396 },
      select: { id: true },
    });
    expect(watchlistCreate).toHaveBeenCalledWith({
      data: { userId: 7, seriesId: 42 },
    });
    expect(result).toEqual({ seriesId: 1396 });
  });

  it('returns 409 when the series is already in the watchlist', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    watchlistCreate.mockRejectedValue({ code: 'P2002' });

    await expect(service.add(7, { seriesId: 1396 })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('returns 404 when adding a series that does not exist', async () => {
    seriesFindUnique.mockResolvedValue(null);

    await expect(service.add(7, { seriesId: 999999 })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lists only the caller items with clamped pagination', async () => {
    watchlistFindMany.mockResolvedValue([
      { series: { tmdbId: 1396, title: 'Breaking Bad' } },
    ]);
    watchlistCount.mockResolvedValue(1);

    const result = await service.list(7, { page: 2, limit: 100 });

    expect(watchlistFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 7 },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: 50,
        take: 50,
      }),
    );
    expect(watchlistCount).toHaveBeenCalledWith({ where: { userId: 7 } });
    expect(result).toMatchObject({
      items: [{ tmdbId: 1396, title: 'Breaking Bad' }],
      total: 1,
      page: 2,
      limit: 50,
      totalPages: 1,
    });
  });

  it('sorts by rating in both directions with stable tie-breakers', async () => {
    watchlistFindMany.mockResolvedValue([]);
    watchlistCount.mockResolvedValue(0);

    await service.list(7, { sort: 'rating' });
    expect(watchlistFindMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        orderBy: [
          { series: { worthScore: { sort: 'desc', nulls: 'last' } } },
          { series: { voteCount: 'desc' } },
          { id: 'asc' },
        ],
      }),
    );

    await service.list(7, { sort: 'rating-asc' });
    expect(watchlistFindMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        orderBy: [
          { series: { worthScore: { sort: 'asc', nulls: 'last' } } },
          { series: { voteCount: 'desc' } },
          { id: 'asc' },
        ],
      }),
    );

    await service.list(7, { sort: 'recent' });
    expect(watchlistFindMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
  });

  it('removes only the caller own item', async () => {
    watchlistDeleteMany.mockResolvedValue({ count: 1 });

    const result = await service.remove(7, 1396);

    expect(watchlistDeleteMany).toHaveBeenCalledWith({
      where: {
        userId: 7,
        series: { is: { tmdbId: 1396 } },
      },
    });
    expect(result).toEqual({ success: true });
  });

  it('returns 404 when removing a series not on the caller list', async () => {
    watchlistDeleteMany.mockResolvedValue({ count: 0 });

    await expect(service.remove(7, 1396)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
