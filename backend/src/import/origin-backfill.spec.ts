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
 * an unbounded sweep over the whole catalogue.
 */
describe('origin backfills', () => {
  it('clamps the per-run limit', () => {
    expect(clampOriginBackfillLimit()).toBe(300);
    expect(clampOriginBackfillLimit(0)).toBe(300);
    expect(clampOriginBackfillLimit(50)).toBe(50);
    expect(clampOriginBackfillLimit(99999)).toBe(1000);
  });

  it('country backfill takes a bounded slice and reports remaining', async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: 1, tmdbId: 11 }]);
    const update = vi.fn().mockResolvedValue({});
    const count = vi.fn().mockResolvedValue(42);
    const prisma = {
      series: { findMany, update, count },
    } as unknown as PrismaService;
    const tmdb = {
      fetchSeriesDetails: vi.fn().mockResolvedValue({ origin_country: ['KR'] }),
    } as unknown as TmdbClient;

    const summary = await new CountryBackfillService(prisma, tmdb).backfill(25);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { originCountry: null },
        take: 25,
      }),
    );
    expect(update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { originCountry: 'KR' },
    });
    expect(summary).toMatchObject({ updated: 1, remaining: 42 });
  });

  it('language backfill fills every null language, not only animation', async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: 2, tmdbId: 22 }]);
    const update = vi.fn().mockResolvedValue({});
    const count = vi.fn().mockResolvedValue(7);
    const prisma = {
      series: { findMany, update, count },
    } as unknown as PrismaService;
    const tmdb = {
      fetchSeriesDetails: vi
        .fn()
        .mockResolvedValue({ original_language: 'ko' }),
    } as unknown as TmdbClient;

    const summary = await new LanguageBackfillService(prisma, tmdb).backfill();

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { originalLanguage: null },
        take: 300,
      }),
    );
    expect(update).toHaveBeenCalledWith({
      where: { id: 2 },
      data: { originalLanguage: 'ko' },
    });
    expect(summary).toMatchObject({ updated: 1, remaining: 7 });
  });
});
