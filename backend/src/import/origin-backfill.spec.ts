import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import {
  clampOriginBackfillLimit,
  CountryBackfillService,
} from './country-backfill.service';
import { LanguageBackfillService } from './language-backfill.service';
import type { TmdbClient } from './tmdb.client';

/**
 * Country/language backfills are bounded and resumable: one run
 * fills at most `limit` series (default 300) and reports how many
 * are still missing, so re-running continues instead of restarting
 * an unbounded sweep over the whole catalogue. Blank/failed rows
 * must not block the rows behind them.
 */
describe('origin backfills', () => {
  it('clamps the per-run limit', () => {
    expect(clampOriginBackfillLimit()).toBe(300);
    expect(clampOriginBackfillLimit(0)).toBe(300);
    expect(clampOriginBackfillLimit(50)).toBe(50);
    expect(clampOriginBackfillLimit(99999)).toBe(1000);
  });

  it('country backfill takes a bounded slice and reports remaining', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([{ id: 1, tmdbId: 11 }])
      .mockResolvedValue([]);
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const count = vi.fn().mockResolvedValue(42);
    const prisma = {
      series: { findMany, updateMany, count },
    } as unknown as PrismaService;
    const tmdb = {
      // Blank first entry + lower-case: stored normalized as 'KR'.
      fetchSeriesDetails: vi
        .fn()
        .mockResolvedValue({ origin_country: ['', 'kr'] }),
    } as unknown as TmdbClient;

    const summary = await new CountryBackfillService(prisma, tmdb).backfill(25);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [{ OR: [{ originCountry: null }, { originCountry: '' }] }],
        },
        take: 25,
      }),
    );
    // Guarded write: only fills a row that is still missing.
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: 1,
        OR: [{ originCountry: null }, { originCountry: '' }],
      },
      data: { originCountry: 'KR' },
    });
    expect(summary).toMatchObject({
      updated: 1,
      remaining: 42,
      nextAfterId: 1,
    });
  });

  it('language backfill fills every missing language, not only animation', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([{ id: 2, tmdbId: 22 }])
      .mockResolvedValue([]);
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const count = vi.fn().mockResolvedValue(7);
    const prisma = {
      series: { findMany, updateMany, count },
    } as unknown as PrismaService;
    const tmdb = {
      fetchSeriesDetails: vi
        .fn()
        .mockResolvedValue({ original_language: 'KO' }),
    } as unknown as TmdbClient;

    const summary = await new LanguageBackfillService(prisma, tmdb).backfill();

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [{ OR: [{ originalLanguage: null }, { originalLanguage: '' }] }],
        },
        take: 300,
      }),
    );
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: 2,
        OR: [{ originalLanguage: null }, { originalLanguage: '' }],
      },
      data: { originalLanguage: 'ko' },
    });
    expect(summary).toMatchObject({ updated: 1, remaining: 7 });
  });

  it('blank and failed rows do not block later rows in the same run', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([
        { id: 1, tmdbId: 11 },
        { id: 2, tmdbId: 22 },
      ])
      .mockResolvedValueOnce([{ id: 3, tmdbId: 33 }])
      .mockResolvedValue([]);
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const count = vi.fn().mockResolvedValue(2);
    const prisma = {
      series: { findMany, updateMany, count },
    } as unknown as PrismaService;
    const fetchSeriesDetails = vi.fn((tmdbId: number) => {
      if (tmdbId === 11) {
        return Promise.reject(new Error('TMDB 404'));
      }
      if (tmdbId === 22) {
        return Promise.resolve({ original_language: '' });
      }
      return Promise.resolve({ original_language: 'en' });
    });
    const tmdb = { fetchSeriesDetails } as unknown as TmdbClient;

    const summary = await new LanguageBackfillService(prisma, tmdb).backfill(2);

    expect(summary).toMatchObject({
      processed: 3,
      updated: 1,
      skipped: 1,
      failed: 1,
      remaining: 2,
      nextAfterId: 3,
    });
    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { originalLanguage: 'en' } }),
    );
    // The second slice excludes the rows already attempted.
    expect(findMany.mock.calls[1]?.[0]).toMatchObject({
      where: {
        AND: [
          { OR: [{ originalLanguage: null }, { originalLanguage: '' }] },
          { id: { notIn: [1, 2] } },
        ],
      },
    });
  });

  it('afterId scans past a stretch of blank rows', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const count = vi.fn().mockResolvedValue(5);
    const prisma = {
      series: { findMany, updateMany: vi.fn(), count },
    } as unknown as PrismaService;
    const tmdb = {
      fetchSeriesDetails: vi.fn(),
    } as unknown as TmdbClient;

    const summary = await new LanguageBackfillService(prisma, tmdb).backfill(
      300,
      900,
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            { OR: [{ originalLanguage: null }, { originalLanguage: '' }] },
            { id: { gt: 900 } },
          ],
        },
      }),
    );
    expect(summary).toMatchObject({ processed: 0, remaining: 5 });
  });
});
