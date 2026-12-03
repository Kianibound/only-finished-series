import { BadRequestException, ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../database/prisma.service';
import { periodRange } from './recap-time';
import { RecapsService } from './recaps.service';

const NOW = new Date('2026-12-03T10:00:00Z');

const storedStats = {
  seriesCount: 2,
  totalMinutes: 120,
  favouriteGenre: { name: 'Drama', slug: 'drama', minutes: 120, count: 2 },
  topNetwork: { name: 'HBO', slug: 'hbo', minutes: 120, count: 2 },
  longestSeries: {
    tmdbId: 1,
    title: 'Alpha',
    minutes: 120,
    episodeCount: 2,
  },
};

function storedRow() {
  return {
    periodType: 'MONTHLY' as const,
    periodKey: '2026-11',
    stats: storedStats,
    createdAt: NOW,
  };
}

function watched(
  tmdbId: number,
  title: string,
  episodeCount: number,
  episodeRuntime: number | null,
  genres: Array<{ name: string; slug: string }>,
  networks: Array<{ name: string; slug: string }>,
) {
  return {
    series: {
      tmdbId,
      title,
      episodeCount,
      episodeRuntime,
      genres,
      networks,
    },
  };
}

const drama = { name: 'Drama', slug: 'drama' };
const comedy = { name: 'Comedy', slug: 'comedy' };
const hbo = { name: 'HBO', slug: 'hbo' };
const netflix = { name: 'Netflix', slug: 'netflix' };

describe('RecapsService', () => {
  const recapFindUnique = vi.fn();
  const recapCreate = vi.fn();
  const watchedFindMany = vi.fn();
  const shareEventCreate = vi.fn();

  const prisma = {
    recap: { findUnique: recapFindUnique, create: recapCreate },
    watchedSeries: { findMany: watchedFindMany },
    shareEvent: { create: shareEventCreate },
  } as unknown as PrismaService;

  const service = new RecapsService(prisma);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists the two previous months and the previous year', () => {
    const result = service.listPeriods(NOW);

    expect(result.periods.map((period) => period.periodKey)).toEqual([
      '2026-11',
      '2026-10',
      '2025',
    ]);
  });

  it('rejects an invalid period key', async () => {
    await expect(service.getRecap(7, '2026-13', NOW)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects a period that has not finished yet', async () => {
    await expect(service.getRecap(7, '2026-12', NOW)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('returns a stored recap without recomputing it', async () => {
    recapFindUnique.mockResolvedValue(storedRow());

    const result = await service.getRecap(7, '2026-11', NOW);

    expect(recapFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId_periodType_periodKey: {
            userId: 7,
            periodType: 'MONTHLY',
            periodKey: '2026-11',
          },
        },
      }),
    );
    expect(watchedFindMany).not.toHaveBeenCalled();
    expect(result.stats).toEqual(storedStats);
    expect(result.empty).toBe(false);
  });

  it('returns an empty state without storing an empty period', async () => {
    recapFindUnique.mockResolvedValue(null);
    watchedFindMany.mockResolvedValue([]);

    const result = await service.getRecap(7, '2026-11', NOW);
    const range = periodRange('MONTHLY', '2026-11');

    expect(watchedFindMany).toHaveBeenCalledWith({
      where: {
        userId: 7,
        fresh: true,
        watchedAt: { gte: range.start, lt: range.end },
      },
      select: expect.any(Object),
    });
    expect(recapCreate).not.toHaveBeenCalled();
    expect(result.empty).toBe(true);
    expect(result.stats).toBeNull();
  });

  it('builds and stores the recap stats', async () => {
    recapFindUnique.mockResolvedValue(null);
    watchedFindMany.mockResolvedValue([
      watched(1, 'Alpha', 10, 60, [drama], [hbo]),
      watched(2, 'Beta', 5, 30, [drama, comedy], [netflix]),
      watched(3, 'Gamma', 8, null, [comedy], [netflix]),
    ]);
    recapCreate.mockImplementation(
      ({ data }: { data: { stats: unknown } }) => ({
        periodType: 'MONTHLY',
        periodKey: '2026-11',
        stats: data.stats,
        createdAt: NOW,
      }),
    );

    const result = await service.getRecap(7, '2026-11', NOW);

    expect(recapCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 7,
          periodType: 'MONTHLY',
          periodKey: '2026-11',
        }),
      }),
    );
    expect(result.stats).toMatchObject({
      seriesCount: 3,
      totalMinutes: 750,
      favouriteGenre: { slug: 'drama', minutes: 750, count: 2 },
      topNetwork: { slug: 'hbo', minutes: 600, count: 1 },
      longestSeries: {
        tmdbId: 1,
        title: 'Alpha',
        minutes: 600,
        episodeCount: 10,
      },
    });
  });

  it('breaks a genre tie by frequency, then name', async () => {
    recapFindUnique.mockResolvedValue(null);
    watchedFindMany.mockResolvedValue([
      watched(1, 'Alpha', 10, 60, [drama], [hbo]),
      watched(2, 'Beta', 10, 60, [comedy], [netflix]),
      watched(3, 'Gamma', 8, null, [comedy], [netflix]),
    ]);
    recapCreate.mockImplementation(
      ({ data }: { data: { stats: unknown } }) => ({
        periodType: 'MONTHLY',
        periodKey: '2026-11',
        stats: data.stats,
        createdAt: NOW,
      }),
    );

    const result = await service.getRecap(7, '2026-11', NOW);

    expect(result.stats?.favouriteGenre).toMatchObject({
      slug: 'comedy',
      minutes: 600,
      count: 2,
    });
  });

  it('falls back to episode count for the longest series', async () => {
    recapFindUnique.mockResolvedValue(null);
    watchedFindMany.mockResolvedValue([
      watched(1, 'Alpha', 5, null, [drama], [hbo]),
      watched(2, 'Beta', 9, null, [drama], [hbo]),
    ]);
    recapCreate.mockImplementation(
      ({ data }: { data: { stats: unknown } }) => ({
        periodType: 'MONTHLY',
        periodKey: '2026-11',
        stats: data.stats,
        createdAt: NOW,
      }),
    );

    const result = await service.getRecap(7, '2026-11', NOW);

    expect(result.stats?.longestSeries).toMatchObject({
      tmdbId: 2,
      episodeCount: 9,
      minutes: 0,
    });
  });

  it('returns the winning recap when a concurrent build hits the unique constraint', async () => {
    recapFindUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(storedRow());
    watchedFindMany.mockResolvedValue([
      watched(1, 'Alpha', 10, 60, [drama], [hbo]),
    ]);
    recapCreate.mockRejectedValue({ code: 'P2002' });

    const result = await service.getRecap(7, '2026-11', NOW);

    expect(result.stats).toEqual(storedStats);
  });

  it('requires a built recap before recording a share', async () => {
    recapFindUnique.mockResolvedValue(null);

    await expect(
      service.recordShare(7, '2026-11', 'telegram'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('records a share event for a built recap', async () => {
    recapFindUnique.mockResolvedValue({ id: 3 });
    shareEventCreate.mockResolvedValue({});

    const result = await service.recordShare(7, '2026-11', 'telegram');

    expect(shareEventCreate).toHaveBeenCalledWith({
      data: { userId: 7, kind: 'telegram' },
    });
    expect(result).toEqual({ recorded: true });
  });
});
