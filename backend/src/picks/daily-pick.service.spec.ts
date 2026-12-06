import { ConflictException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../database/prisma.service';
import { DailyPickService } from './daily-pick.service';

const NOW = new Date('2026-12-03T10:00:00Z');
const DAY = '2026-12-03';

function pickSeries(tmdbId: number, title: string) {
  return {
    tmdbId,
    title,
    originalTitle: title,
    persianTitle: null,
    overview: 'overview',
    overviewFa: null,
    type: 'SERIES' as const,
    status: 'ENDED',
    firstAirYear: 2008,
    lastAirYear: 2013,
    seasonCount: 5,
    episodeCount: 62,
    episodeRuntime: 47,
    voteAverage: 8.9,
    voteCount: 100,
    posterPath: null,
    backdropPath: null,
    genres: [{ name: 'Drama', slug: 'drama' }],
  };
}

const seriesA = pickSeries(1396, 'Breaking Bad');
const seriesB = pickSeries(1, 'Dark');

function pickRow(
  series: ReturnType<typeof pickSeries>,
  previous: ReturnType<typeof pickSeries> | null = null,
  previousSeriesId: number | null = null,
  acceptedAt: Date | null = null,
) {
  return {
    dayKey: DAY,
    previousSeriesId,
    acceptedAt,
    series,
    previousSeries: previous,
  };
}

describe('DailyPickService', () => {
  const dailyPickFindUnique = vi.fn();
  const dailyPickCreate = vi.fn();
  const dailyPickUpdateMany = vi.fn();
  const watchlistFindMany = vi.fn();
  const watchlistCount = vi.fn();

  const txFindUnique = vi.fn();
  const txUpdateMany = vi.fn();
  const txWatchlistFindMany = vi.fn();

  const tx = {
    dailyPick: {
      findUnique: txFindUnique,
      updateMany: txUpdateMany,
    },
    watchlistItem: { findMany: txWatchlistFindMany },
  };

  const prisma = {
    dailyPick: {
      findUnique: dailyPickFindUnique,
      create: dailyPickCreate,
      updateMany: dailyPickUpdateMany,
    },
    watchlistItem: {
      findMany: watchlistFindMany,
      count: watchlistCount,
    },
    $transaction: vi.fn(async (callback: (client: unknown) => unknown) =>
      callback(tx),
    ),
  } as unknown as PrismaService;

  const service = new DailyPickService(prisma);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns no pick before the first draw', async () => {
    dailyPickFindUnique.mockResolvedValue(null);

    const result = await service.getToday(7, NOW);

    expect(result).toEqual({
      dayKey: DAY,
      series: null,
      previousSeries: null,
      rerolled: false,
      accepted: false,
      reason: null,
    });
  });

  it('creates today’s pick from the unwatched watchlist pool', async () => {
    dailyPickFindUnique.mockResolvedValue(null);
    watchlistCount.mockResolvedValue(2);
    watchlistFindMany.mockResolvedValue([
      { seriesId: 1, series: seriesA },
      { seriesId: 2, series: seriesB },
    ]);
    dailyPickCreate.mockResolvedValue(pickRow(seriesA));

    const result = await service.draw(7, {}, NOW);

    expect(dailyPickCreate).toHaveBeenCalledWith({
      data: { userId: 7, dayKey: DAY, seriesId: 1 },
      select: expect.any(Object),
    });
    expect(result.series).toBe(seriesA);
    expect(result.rerolled).toBe(false);
  });

  it('returns the existing pick instead of drawing again', async () => {
    dailyPickFindUnique.mockResolvedValue(pickRow(seriesA));

    const result = await service.draw(7, {}, NOW);

    expect(result.series).toBe(seriesA);
    expect(watchlistFindMany).not.toHaveBeenCalled();
    expect(dailyPickCreate).not.toHaveBeenCalled();
  });

  it('applies type and genre filters to the pool', async () => {
    dailyPickFindUnique.mockResolvedValue(null);
    watchlistCount.mockResolvedValue(1);
    watchlistFindMany.mockResolvedValue([{ seriesId: 1, series: seriesA }]);
    dailyPickCreate.mockResolvedValue(pickRow(seriesA));

    await service.draw(7, { type: 'SERIES', genre: 'drama' }, NOW);

    expect(watchlistFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: 7,
          series: {
            type: 'SERIES',
            genres: { some: { slug: 'drama' } },
            watchedBy: { none: { userId: 7 } },
          },
        }),
      }),
    );
  });

  it('maps the virtual anime genre to animation + Japanese origin', async () => {
    dailyPickFindUnique.mockResolvedValue(null);
    watchlistCount.mockResolvedValue(1);
    watchlistFindMany.mockResolvedValue([{ seriesId: 1, series: seriesA }]);
    dailyPickCreate.mockResolvedValue(pickRow(seriesA));

    await service.draw(7, { genre: 'anime' }, NOW);

    expect(watchlistFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: 7,
          series: {
            AND: [
              { genres: { some: { slug: 'animation' } } },
              { OR: [{ originalLanguage: 'ja' }, { originCountry: 'JP' }] },
            ],
            watchedBy: { none: { userId: 7 } },
          },
        }),
      }),
    );
  });

  it('reports an empty watchlist without creating a pick', async () => {
    dailyPickFindUnique.mockResolvedValue(null);
    watchlistCount.mockResolvedValue(0);

    const result = await service.draw(7, {}, NOW);

    expect(result.reason).toBe('empty-watchlist');
    expect(result.series).toBeNull();
    expect(dailyPickCreate).not.toHaveBeenCalled();
  });

  it('reports no-match when the filters empty the pool', async () => {
    dailyPickFindUnique.mockResolvedValue(null);
    watchlistCount.mockResolvedValue(1);
    watchlistFindMany.mockResolvedValue([]);

    const result = await service.draw(7, { genre: 'comedy' }, NOW);

    expect(result.reason).toBe('no-match');
    expect(dailyPickCreate).not.toHaveBeenCalled();
  });

  it('returns the winning pick when a concurrent draw hits the unique constraint', async () => {
    dailyPickFindUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(pickRow(seriesB));
    watchlistCount.mockResolvedValue(2);
    watchlistFindMany.mockResolvedValue([{ seriesId: 1, series: seriesA }]);
    dailyPickCreate.mockRejectedValue({ code: 'P2002' });

    const result = await service.draw(7, {}, NOW);

    expect(result.series).toBe(seriesB);
  });

  it('re-rolls to a different series and keeps the previous one', async () => {
    txFindUnique
      .mockResolvedValueOnce({
        id: 3,
        seriesId: 1,
        previousSeriesId: null,
      })
      .mockResolvedValueOnce(pickRow(seriesB, seriesA, 1));
    txWatchlistFindMany.mockResolvedValue([{ seriesId: 2, series: seriesB }]);
    txUpdateMany.mockResolvedValue({ count: 1 });

    const result = await service.reroll(7, {}, NOW);

    expect(txWatchlistFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          seriesId: { not: 1 },
          series: expect.objectContaining({
            watchedBy: { none: { userId: 7 } },
          }),
        }),
      }),
    );
    expect(txUpdateMany).toHaveBeenCalledWith({
      where: { id: 3, previousSeriesId: null },
      data: { previousSeriesId: 1, seriesId: 2 },
    });
    expect(result.rerolled).toBe(true);
    expect(result.series).toBe(seriesB);
    expect(result.previousSeries).toBe(seriesA);
  });

  it('does not re-roll twice', async () => {
    txFindUnique
      .mockResolvedValueOnce({
        id: 3,
        seriesId: 2,
        previousSeriesId: 1,
      })
      .mockResolvedValueOnce(pickRow(seriesB, seriesA, 1));

    const result = await service.reroll(7, {}, NOW);

    expect(result.reason).toBe('already-rerolled');
    expect(txUpdateMany).not.toHaveBeenCalled();
  });

  it('keeps the pick when no other series matches', async () => {
    txFindUnique
      .mockResolvedValueOnce({
        id: 3,
        seriesId: 1,
        previousSeriesId: null,
      })
      .mockResolvedValueOnce(pickRow(seriesA));
    txWatchlistFindMany.mockResolvedValue([]);

    const result = await service.reroll(7, { genre: 'comedy' }, NOW);

    expect(result.reason).toBe('no-other-match');
    expect(result.series).toBe(seriesA);
    expect(txUpdateMany).not.toHaveBeenCalled();
  });

  it('requires a pick before re-rolling', async () => {
    txFindUnique.mockResolvedValue(null);

    await expect(service.reroll(7, {}, NOW)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('accepts the pick once and reports it', async () => {
    dailyPickFindUnique
      .mockResolvedValueOnce({ id: 3 })
      .mockResolvedValueOnce(pickRow(seriesA, null, null, NOW));
    dailyPickUpdateMany.mockResolvedValue({ count: 1 });

    const result = await service.accept(7, NOW);

    expect(dailyPickUpdateMany).toHaveBeenCalledWith({
      where: { id: 3, acceptedAt: null },
      data: { acceptedAt: NOW },
    });
    expect(result.accepted).toBe(true);
  });

  it('requires a pick before accepting', async () => {
    dailyPickFindUnique.mockResolvedValue(null);

    await expect(service.accept(7, NOW)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
