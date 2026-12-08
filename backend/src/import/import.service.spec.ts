import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { ImportService, weeklyCheckSinceDate } from './import.service';
import type { ImdbDatasetsService } from './imdb-datasets.service';
import type { ImportVerificationService } from './import.verification.service';
import type { OmdbTiebreaker } from './omdb.types';
import type { TmdbClient } from './tmdb.client';
import type { CreditsService } from './credits.service';
import type {
  TmdbDiscoverItem,
  TmdbSeriesDetailsWithCredits,
} from './tmdb.types';

const omdb: OmdbTiebreaker = {
  configured: false,
  found: false,
  title: null,
  year: null,
  totalSeasons: null,
  error: null,
};

function makeDetails(id: number, name: string): TmdbSeriesDetailsWithCredits {
  return {
    id,
    name,
    original_name: name,
    overview: `${name} overview`,
    status: 'Ended',
    type: 'Scripted',
    first_air_date: '2008-01-20',
    last_air_date: '2013-09-29',
    number_of_seasons: 5,
    number_of_episodes: 62,
    episode_run_time: [47],
    vote_average: 8.9,
    vote_count: 14000,
    poster_path: '/poster.jpg',
    backdrop_path: '/backdrop.jpg',
    credits: {
      id,
      cast: [],
      crew: [],
    },
    videos: {
      id,
      results: [],
    },
    created_by: [],
    genres: [{ id: 18, name: 'Drama' }],
    networks: [{ id: 174, name: 'AMC', logo_path: '/amc.png' }],
    seasons: [
      {
        season_number: 1,
        episode_count: 7,
        air_date: '2008-01-20',
        poster_path: '/season-1.jpg',
      },
    ],
  };
}

function makeDiscoverItem(id: number, name: string): TmdbDiscoverItem {
  return {
    id,
    name,
    original_name: name,
    overview: `${name} overview`,
    first_air_date: '2008-01-20',
    last_air_date: '2013-09-29',
    vote_average: 8.9,
    vote_count: 14000,
    poster_path: '/poster.jpg',
    backdrop_path: '/backdrop.jpg',
    type: 'Scripted',
  };
}

describe('ImportService verification gate', () => {
  const fetchEndedSeries = vi.fn();
  const fetchEndedSeriesByRating = vi.fn();
  const fetchSeriesDetailsWithCredits = vi.fn();
  const upsertCreditsForSeries = vi.fn();
  const genreUpsert = vi.fn();
  const networkFindUnique = vi.fn();
  const networkCreate = vi.fn();
  const seriesUpsert = vi.fn();
  const verify = vi.fn();
  const hasCachedDataset = vi.fn();
  const loadEndYears = vi.fn();

  const tmdbClient = {
    fetchEndedSeries,
    fetchEndedSeriesByRating,
    fetchSeriesDetailsWithCredits,
  } as unknown as TmdbClient;

  const prisma = {
    genre: { upsert: genreUpsert },
    network: {
      findUnique: networkFindUnique,
      create: networkCreate,
    },
    series: { upsert: seriesUpsert },
  } as unknown as PrismaService;

  const verificationService = {
    verify,
  } as unknown as ImportVerificationService;

  const creditsService = {
    upsertCreditsForSeries,
  } as unknown as CreditsService;

  const imdbDatasets = {
    hasCachedDataset,
    loadEndYears,
  } as unknown as ImdbDatasetsService;

  const configService = new ConfigService({
    TMDB_IMPORT_LIMIT: 2,
  });

  const service = new ImportService(
    tmdbClient,
    prisma,
    configService,
    verificationService,
    creditsService,
    imdbDatasets,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    hasCachedDataset.mockResolvedValue(true);
    loadEndYears.mockResolvedValue(new Map([['tt0903747', 2013]]));
    fetchEndedSeries.mockResolvedValue([
      makeDiscoverItem(1, 'Mismatch Show'),
      makeDiscoverItem(2, 'Agreeing Show'),
    ]);
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(
        makeDetails(id, id === 2 ? 'Agreeing Show' : 'Mismatch Show'),
      ),
    );
    verify
      .mockResolvedValueOnce({
        ok: false,
        issues: [
          {
            field: 'seasonCount',
            tmdbValue: '5',
            tvmazeValue: '4',
          },
        ],
        tvmaze: null,
        omdb,
      })
      .mockResolvedValueOnce({ ok: true });
    genreUpsert.mockResolvedValue({ id: 1 });
    networkFindUnique.mockResolvedValue(null);
    networkCreate.mockResolvedValue({ id: 1 });
    seriesUpsert.mockResolvedValue({ id: 2 });
    upsertCreditsForSeries.mockResolvedValue(undefined);
  });

  it('stores agreeing series and skips disagreing ones', async () => {
    const summary = await service.run();

    expect(summary).toEqual({
      discovered: 2,
      mapped: 2,
      imported: 1,
      skipped: 1,
      failed: 0,
      importedSeries: [{ tmdbId: 2, name: 'Agreeing Show' }],
      mappingSkipped: 0,
      reviewListed: 1,
    });
    expect(verify).toHaveBeenCalledTimes(2);
    expect(seriesUpsert).toHaveBeenCalledTimes(1);
    expect(seriesUpsert.mock.calls[0]?.[0]).toMatchObject({
      where: { tmdbId: 2 },
    });
  });

  it('loads IMDb end years once per import batch and passes them to verify', async () => {
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve({
        ...makeDetails(id, id === 2 ? 'Agreeing Show' : 'Mismatch Show'),
        external_ids: { imdb_id: 'tt0903747', tvdb_id: 81189 },
      }),
    );
    verify.mockReset();
    verify.mockResolvedValue({ ok: true });

    const summary = await service.run();

    expect(loadEndYears).toHaveBeenCalledTimes(1);
    expect(loadEndYears).toHaveBeenCalledWith(new Set(['tt0903747']));
    expect(verify).toHaveBeenCalledTimes(2);
    expect(verify).toHaveBeenNthCalledWith(1, expect.anything(), {
      imdbEndYear: 2013,
    });
    expect(verify).toHaveBeenNthCalledWith(2, expect.anything(), {
      imdbEndYear: 2013,
    });
    expect(summary.imported).toBe(2);
  });

  it('skips the IMDb vote when the dataset is not cached', async () => {
    hasCachedDataset.mockResolvedValue(false);
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve({
        ...makeDetails(id, 'Show'),
        external_ids: { imdb_id: 'tt0903747', tvdb_id: 81189 },
      }),
    );
    verify.mockReset();
    verify.mockResolvedValue({ ok: true });

    await service.run();

    expect(loadEndYears).not.toHaveBeenCalled();
    expect(verify).toHaveBeenCalledWith(expect.anything(), {
      imdbEndYear: null,
    });
  });

  it('runs the rating pass with the rating default limit', async () => {
    fetchEndedSeriesByRating.mockResolvedValue([
      makeDiscoverItem(3, 'Rated Show'),
    ]);
    verify.mockReset();
    verify.mockResolvedValue({ ok: true });
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(makeDetails(id, 'Rated Show')),
    );

    const summary = await service.runRated();

    expect(fetchEndedSeriesByRating).toHaveBeenCalledWith(1000);
    expect(fetchEndedSeries).not.toHaveBeenCalled();
    expect(summary).toEqual({
      discovered: 1,
      mapped: 1,
      imported: 1,
      skipped: 0,
      failed: 0,
      importedSeries: [{ tmdbId: 3, name: 'Rated Show' }],
      mappingSkipped: 0,
      reviewListed: 0,
    });
    expect(seriesUpsert).toHaveBeenCalledTimes(1);
  });

  it('force-imports a series when only the status check fails', async () => {
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(makeDetails(id, 'Fargo')),
    );
    verify.mockReset();
    verify.mockResolvedValue({
      ok: false,
      issues: [
        {
          field: 'status',
          tmdbValue: 'ENDED',
          tvmazeValue: 'To Be Determined',
        },
      ],
      tvmaze: null,
      omdb,
    });

    const summary = await service.runForcedImport(60622);

    expect(fetchSeriesDetailsWithCredits).toHaveBeenCalledWith(60622);
    expect(summary).toEqual({
      discovered: 1,
      mapped: 1,
      imported: 1,
      skipped: 0,
      failed: 0,
      importedSeries: [{ tmdbId: 60622, name: 'Fargo' }],
    });
    expect(seriesUpsert).toHaveBeenCalledTimes(1);
    expect(seriesUpsert.mock.calls[0]?.[0]).toMatchObject({
      where: { tmdbId: 60622 },
    });
  });

  it('aborts a forced import on a non-status mismatch', async () => {
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(makeDetails(id, 'Fargo')),
    );
    verify.mockReset();
    verify.mockResolvedValue({
      ok: false,
      issues: [
        {
          field: 'seasonCount',
          tmdbValue: '5',
          tvmazeValue: '4',
        },
      ],
      tvmaze: null,
      omdb,
    });

    const summary = await service.runForcedImport(60622);

    expect(summary).toEqual({
      discovered: 1,
      mapped: 1,
      imported: 0,
      skipped: 1,
      failed: 0,
      importedSeries: [],
    });
    expect(seriesUpsert).not.toHaveBeenCalled();
  });

  it('persists the official trailer fields on upsert', async () => {
    verify.mockResolvedValue({ ok: true });
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve({
        ...makeDetails(id, `Show ${id}`),
        videos: {
          id,
          results: [
            {
              id: 'trailer',
              name: 'Official Trailer',
              key: 'trailer-key',
              site: 'YouTube',
              type: 'Trailer',
              official: true,
              published_at: '2013-02-01T00:00:00.000Z',
            },
          ],
        },
      }),
    );

    await service.run();

    expect(seriesUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          trailerSite: 'YouTube',
          trailerKey: 'trailer-key',
          trailerType: 'Trailer',
        }),
        update: expect.objectContaining({
          trailerSite: 'YouTube',
          trailerKey: 'trailer-key',
          trailerType: 'Trailer',
        }),
      }),
    );
  });

  it('persists the episode runtime on upsert', async () => {
    verify.mockResolvedValue({ ok: true });

    await service.run();

    expect(seriesUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ episodeRuntime: 47 }),
        update: expect.objectContaining({ episodeRuntime: 47 }),
      }),
    );
  });
});

describe('ImportService weekly check', () => {
  const fetchRecentlyEndedSeries = vi.fn();
  const fetchRecentlyCanceledSeries = vi.fn();
  const fetchSeriesDetailsWithCredits = vi.fn();
  const seriesFindMany = vi.fn();
  const upsertCreditsForSeries = vi.fn();
  const genreUpsert = vi.fn();
  const networkFindUnique = vi.fn();
  const networkCreate = vi.fn();
  const seriesUpsert = vi.fn();
  const verify = vi.fn();
  const hasCachedDataset = vi.fn();
  const loadEndYears = vi.fn();

  const tmdbClient = {
    fetchRecentlyEndedSeries,
    fetchRecentlyCanceledSeries,
    fetchSeriesDetailsWithCredits,
  } as unknown as TmdbClient;

  const prisma = {
    genre: { upsert: genreUpsert },
    network: {
      findUnique: networkFindUnique,
      create: networkCreate,
    },
    series: { upsert: seriesUpsert, findMany: seriesFindMany },
  } as unknown as PrismaService;

  const verificationService = {
    verify,
  } as unknown as ImportVerificationService;

  const creditsService = {
    upsertCreditsForSeries,
  } as unknown as CreditsService;

  const imdbDatasets = {
    hasCachedDataset,
    loadEndYears,
  } as unknown as ImdbDatasetsService;

  const service = new ImportService(
    tmdbClient,
    prisma,
    new ConfigService({}),
    verificationService,
    creditsService,
    imdbDatasets,
  );

  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    hasCachedDataset.mockResolvedValue(true);
    loadEndYears.mockResolvedValue(new Map());
    fetchRecentlyEndedSeries.mockResolvedValue([
      makeDiscoverItem(1, 'Ended Show'),
      makeDiscoverItem(2, 'Shared Show'),
    ]);
    fetchRecentlyCanceledSeries.mockResolvedValue([
      makeDiscoverItem(2, 'Shared Show'),
      makeDiscoverItem(3, 'Canceled Show'),
    ]);
    seriesFindMany.mockResolvedValue([{ tmdbId: 2 }]);
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(makeDetails(id, `Show ${id}`)),
    );
    verify.mockResolvedValue({ ok: true });
    genreUpsert.mockResolvedValue({ id: 1 });
    networkFindUnique.mockResolvedValue(null);
    networkCreate.mockResolvedValue({ id: 1 });
    seriesUpsert.mockResolvedValue({ id: 1 });
    upsertCreditsForSeries.mockResolvedValue(undefined);
  });

  it('skips already-known ids before fetching details', async () => {
    const summary = await service.runWeeklyCheck();

    expect(fetchRecentlyEndedSeries).toHaveBeenCalledWith(
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      1000,
    );
    expect(fetchRecentlyCanceledSeries).toHaveBeenCalledWith(
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      1000,
    );
    expect(seriesFindMany).toHaveBeenCalledTimes(1);
    expect(seriesFindMany).toHaveBeenCalledWith({
      where: { tmdbId: { in: [1, 2, 3] } },
      select: { tmdbId: true },
    });
    expect(fetchSeriesDetailsWithCredits).toHaveBeenCalledTimes(2);
    expect(fetchSeriesDetailsWithCredits).toHaveBeenCalledWith(1);
    expect(fetchSeriesDetailsWithCredits).toHaveBeenCalledWith(3);
    expect(fetchSeriesDetailsWithCredits).not.toHaveBeenCalledWith(2);
    expect(summary).toEqual({
      discovered: 3,
      mapped: 2,
      imported: 2,
      skipped: 0,
      failed: 0,
      importedSeries: [
        { tmdbId: 1, name: 'Show 1' },
        { tmdbId: 3, name: 'Show 3' },
      ],
      alreadyKnown: 1,
      newCandidates: 2,
      mappingSkipped: 0,
      reviewListed: 0,
    });
    expect(seriesUpsert).toHaveBeenCalledTimes(2);
  });

  it('dry run imports nothing', async () => {
    const summary = await service.runWeeklyCheck({ dryRun: true });

    expect(seriesFindMany).toHaveBeenCalledTimes(1);
    expect(fetchSeriesDetailsWithCredits).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
    expect(seriesUpsert).not.toHaveBeenCalled();
    expect(summary).toEqual({
      discovered: 3,
      mapped: 0,
      imported: 0,
      skipped: 0,
      failed: 0,
      importedSeries: [],
      alreadyKnown: 1,
      newCandidates: 2,
      wouldCheck: [
        { tmdbId: 1, name: 'Ended Show' },
        { tmdbId: 3, name: 'Canceled Show' },
      ],
      mappingSkipped: 0,
      reviewListed: 0,
    });
  });

  it('defaults to a 14-day window', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T12:00:00.000Z'));

    await service.runWeeklyCheck({ dryRun: true });

    expect(fetchRecentlyEndedSeries).toHaveBeenCalledWith('2026-11-24', 1000);
    expect(fetchRecentlyCanceledSeries).toHaveBeenCalledWith(
      '2026-11-24',
      1000,
    );
  });

  it('uses the requested window', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T12:00:00.000Z'));

    await service.runWeeklyCheck({ sinceDays: 7, dryRun: true });

    expect(fetchRecentlyEndedSeries).toHaveBeenCalledWith('2026-12-01', 1000);
    expect(fetchRecentlyCanceledSeries).toHaveBeenCalledWith(
      '2026-12-01',
      1000,
    );
  });

  it('falls back to 14 days for an invalid window', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T12:00:00.000Z'));

    await service.runWeeklyCheck({ sinceDays: 0, dryRun: true });

    expect(fetchRecentlyEndedSeries).toHaveBeenCalledWith('2026-11-24', 1000);
  });

  it('imports only verified new candidates', async () => {
    seriesFindMany.mockResolvedValue([]);
    verify
      .mockResolvedValueOnce({
        ok: false,
        issues: [
          {
            field: 'status',
            tmdbValue: 'ENDED',
            tvmazeValue: 'Running',
          },
        ],
        tvmaze: null,
        omdb,
      })
      .mockResolvedValue({ ok: true });

    const summary = await service.runWeeklyCheck();

    expect(summary).toEqual({
      discovered: 3,
      mapped: 3,
      imported: 2,
      skipped: 1,
      failed: 0,
      importedSeries: [
        { tmdbId: 2, name: 'Show 2' },
        { tmdbId: 3, name: 'Show 3' },
      ],
      alreadyKnown: 0,
      newCandidates: 3,
      mappingSkipped: 0,
      reviewListed: 1,
    });
    expect(seriesUpsert).toHaveBeenCalledTimes(2);
    expect(seriesUpsert.mock.calls[0]?.[0]).toMatchObject({
      where: { tmdbId: 2 },
    });
    expect(seriesUpsert.mock.calls[1]?.[0]).toMatchObject({
      where: { tmdbId: 3 },
    });
  });

  it('lists imported series names in import order', async () => {
    seriesFindMany.mockResolvedValue([]);

    const summary = await service.runWeeklyCheck();

    expect(summary.importedSeries).toEqual([
      { tmdbId: 1, name: 'Show 1' },
      { tmdbId: 2, name: 'Show 2' },
      { tmdbId: 3, name: 'Show 3' },
    ]);
    expect(summary.reviewListed).toBe(0);
  });

  it('splits skipped into mapping skips and review-listed', async () => {
    seriesFindMany.mockResolvedValue([]);
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(
        id === 1
          ? { ...makeDetails(id, 'Show 1'), status: 'Returning Series' }
          : makeDetails(id, `Show ${id}`),
      ),
    );

    const summary = await service.runWeeklyCheck();

    expect(summary.mapped).toBe(2);
    expect(summary.imported).toBe(2);
    expect(summary.skipped).toBe(1);
    expect(summary.mappingSkipped).toBe(1);
    expect(summary.reviewListed).toBe(0);
    expect(summary.importedSeries).toEqual([
      { tmdbId: 2, name: 'Show 2' },
      { tmdbId: 3, name: 'Show 3' },
    ]);
  });

  it('dry run lists the candidates it would check', async () => {
    const summary = await service.runWeeklyCheck({ dryRun: true });

    expect(summary.wouldCheck).toEqual([
      { tmdbId: 1, name: 'Ended Show' },
      { tmdbId: 3, name: 'Canceled Show' },
    ]);
    expect(summary.importedSeries).toEqual([]);
    expect(summary.mappingSkipped).toBe(0);
    expect(summary.reviewListed).toBe(0);
  });
});

describe('weeklyCheckSinceDate', () => {
  it('subtracts the window in UTC days', () => {
    expect(weeklyCheckSinceDate(14, new Date('2026-12-08T12:00:00.000Z'))).toBe(
      '2026-11-24',
    );
    expect(weeklyCheckSinceDate(7, new Date('2026-12-08T12:00:00.000Z'))).toBe(
      '2026-12-01',
    );
  });

  it('rolls over month and year boundaries', () => {
    expect(weeklyCheckSinceDate(1, new Date('2026-01-01T00:00:00.000Z'))).toBe(
      '2025-12-31',
    );
    expect(weeklyCheckSinceDate(7, new Date('2026-03-01T00:00:00.000Z'))).toBe(
      '2026-02-22',
    );
  });
});
