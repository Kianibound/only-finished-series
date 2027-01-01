import { ConfigService } from '@nestjs/config';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import {
  deeperSearchWindow,
  ImportService,
  weeklyCheckSinceDate,
  weeklyCheckWindows,
} from './import.service';
import { readCheckpoint } from './import-checkpoint';
import { TmdbForbiddenError } from './tmdb.client';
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
  const fetchGoodFinishedSeries = vi.fn();
  const fetchSeriesDetailsWithCredits = vi.fn();
  const upsertCreditsForSeries = vi.fn();
  const genreUpsert = vi.fn();
  const networkFindUnique = vi.fn();
  const networkCreate = vi.fn();
  const seriesUpsert = vi.fn();
  const seriesFindMany = vi.fn();
  const verify = vi.fn();
  const hasCachedDataset = vi.fn();
  const loadEndYears = vi.fn();

  const tmdbClient = {
    fetchEndedSeries,
    fetchEndedSeriesByRating,
    fetchGoodFinishedSeries,
    fetchSeriesDetailsWithCredits,
  } as unknown as TmdbClient;

  const prisma = {
    genre: { upsert: genreUpsert },
    network: {
      findUnique: networkFindUnique,
      create: networkCreate,
    },
    series: {
      upsert: seriesUpsert,
      findMany: seriesFindMany,
      findUnique: vi.fn().mockResolvedValue(null),
      update: vi.fn().mockResolvedValue({}),
    },
    seriesVerdict: {
      aggregate: vi
        .fn()
        .mockResolvedValue({ _avg: { score: null }, _count: { _all: 0 } }),
    },
    episodeRating: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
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
    loadRatings: vi.fn().mockResolvedValue(new Map()),
    loadEpisodeRatings: vi.fn().mockResolvedValue(new Map()),
  } as unknown as ImdbDatasetsService;

  const configService = new ConfigService({
    TMDB_IMPORT_LIMIT: 2,
    IMPORT_CHECKPOINT_PATH: 'off',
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
    seriesFindMany.mockResolvedValue([]);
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
      alreadyKnown: 0,
    });
    expect(verify).toHaveBeenCalledTimes(2);
    expect(seriesUpsert).toHaveBeenCalledTimes(1);
    expect(seriesUpsert.mock.calls[0]?.[0]).toMatchObject({
      where: { tmdbId: 2 },
    });
  });

  it('skips already-known ids before fetching details or verifying', async () => {
    seriesFindMany.mockResolvedValue([{ tmdbId: 1 }]);
    verify.mockReset();
    verify.mockResolvedValue({ ok: true });

    const summary = await service.run();

    expect(seriesFindMany).toHaveBeenCalledWith({
      where: { tmdbId: { in: [1, 2] } },
      select: { tmdbId: true },
    });
    expect(fetchSeriesDetailsWithCredits).toHaveBeenCalledTimes(1);
    expect(fetchSeriesDetailsWithCredits).toHaveBeenCalledWith(2);
    expect(verify).toHaveBeenCalledTimes(1);
    expect(summary.alreadyKnown).toBe(1);
    expect(summary.imported).toBe(1);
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
      alreadyKnown: 0,
    });
    expect(seriesUpsert).toHaveBeenCalledTimes(1);
  });

  it('good-rated dry run estimates coverage and imports nothing', async () => {
    const known = makeDiscoverItem(10, 'Known Good');
    const endedNew = {
      ...makeDiscoverItem(11, 'Ended Good'),
      vote_average: 7.8,
      vote_count: 250,
    };
    const canceledNew = {
      ...makeDiscoverItem(12, 'Canceled Good'),
      vote_average: 8.4,
      vote_count: 900,
    };
    const belowBar = {
      ...makeDiscoverItem(13, 'Below Bar'),
      vote_average: 6.5,
      vote_count: 9000,
    };
    fetchGoodFinishedSeries.mockImplementation((status: number) =>
      Promise.resolve(
        status === 3 ? [known, endedNew, belowBar] : [canceledNew],
      ),
    );
    seriesFindMany.mockResolvedValue([{ tmdbId: 10 }]);

    const summary = await service.runGoodRated({ dryRun: true, limit: 1 });

    expect(fetchGoodFinishedSeries).toHaveBeenCalledWith(
      3,
      expect.any(Function),
    );
    expect(fetchGoodFinishedSeries).toHaveBeenCalledWith(
      4,
      expect.any(Function),
    );
    expect(summary).toMatchObject({
      discovered: 4,
      endedDiscovered: 3,
      canceledDiscovered: 1,
      alreadyKnown: 1,
      newCandidates: 2,
      candidatesThisRun: 1,
      deferredRemaining: 1,
      runsNeeded: 2,
      imported: 0,
    });
    // Most-voted first: the Canceled 900-vote show leads the run.
    expect(summary.wouldCheck).toEqual([
      {
        tmdbId: 12,
        name: 'Canceled Good',
        voteAverage: 8.4,
        voteCount: 900,
      },
    ]);
    expect(fetchSeriesDetailsWithCredits).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
    expect(seriesUpsert).not.toHaveBeenCalled();
  });

  it('good-rated run checks the cap most-voted first and defers the rest', async () => {
    fetchGoodFinishedSeries.mockImplementation((status: number) =>
      Promise.resolve(
        status === 3
          ? [
              {
                ...makeDiscoverItem(21, 'Less Voted'),
                vote_average: 8.0,
                vote_count: 200,
              },
            ]
          : [
              {
                ...makeDiscoverItem(22, 'Most Voted'),
                vote_average: 7.5,
                vote_count: 5000,
              },
            ],
      ),
    );
    verify.mockReset();
    verify.mockResolvedValue({ ok: true });
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(makeDetails(id, 'Most Voted')),
    );

    const summary = await service.runGoodRated({ limit: 1 });

    expect(fetchSeriesDetailsWithCredits).toHaveBeenCalledTimes(1);
    expect(fetchSeriesDetailsWithCredits).toHaveBeenCalledWith(22);
    expect(summary).toMatchObject({
      discovered: 2,
      alreadyKnown: 0,
      newCandidates: 2,
      candidatesThisRun: 1,
      deferredRemaining: 1,
      imported: 1,
    });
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

  it('stores the IMDb id and a TMDB-based initial worth score', async () => {
    verify.mockReset();
    verify.mockResolvedValue({ ok: true });
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve({
        ...makeDetails(id, `Show ${id}`),
        external_ids: { imdb_id: 'tt0903747' },
      }),
    );

    await service.run();

    expect(seriesUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          imdbId: 'tt0903747',
          // TMDB 8.9 / 14,000 votes, Bayesian-shrunk (m=250, C=7).
          externalScore: expect.closeTo(8.87, 2),
          worthScore: expect.closeTo(8.87, 2),
        }),
        update: expect.objectContaining({ imdbId: 'tt0903747' }),
      }),
    );
  });

  it('stores language and country on create and update', async () => {
    verify.mockResolvedValue({ ok: true });
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve({
        ...makeDetails(id, `Show ${id}`),
        original_language: 'en',
        origin_country: ['US'],
      }),
    );

    await service.run();

    expect(seriesUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          originalLanguage: 'en',
          originCountry: 'US',
        }),
        update: expect.objectContaining({
          originalLanguage: 'en',
          originCountry: 'US',
        }),
      }),
    );
  });

  it('never nulls stored language/country on a re-import lacking them', async () => {
    verify.mockResolvedValue({ ok: true });
    // makeDetails carries no original_language / origin_country.
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(makeDetails(id, `Show ${id}`)),
    );

    await service.run();

    const call = seriesUpsert.mock.calls[0]?.[0] as {
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    };
    expect(call.create.originalLanguage).toBeNull();
    expect(call.create.originCountry).toBeNull();
    // undefined = Prisma leaves the stored value unchanged.
    expect(call.update.originalLanguage).toBeUndefined();
    expect(call.update.originCountry).toBeUndefined();
    expect(call.update.persianTitle).toBeUndefined();
    expect(call.update.overviewFa).toBeUndefined();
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
    series: {
      upsert: seriesUpsert,
      findMany: seriesFindMany,
      findUnique: vi.fn().mockResolvedValue(null),
      update: vi.fn().mockResolvedValue({}),
    },
    seriesVerdict: {
      aggregate: vi
        .fn()
        .mockResolvedValue({ _avg: { score: null }, _count: { _all: 0 } }),
    },
    episodeRating: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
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
    loadRatings: vi.fn().mockResolvedValue(new Map()),
    loadEpisodeRatings: vi.fn().mockResolvedValue(new Map()),
  } as unknown as ImdbDatasetsService;

  const service = new ImportService(
    tmdbClient,
    prisma,
    new ConfigService({ IMPORT_CHECKPOINT_PATH: 'off' }),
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
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      1000,
      expect.any(Function),
    );
    expect(fetchRecentlyCanceledSeries).toHaveBeenCalledWith(
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      1000,
      expect.any(Function),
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
      windowSince: expect.any(String),
      windowUntil: expect.any(String),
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
      windowSince: expect.any(String),
      windowUntil: expect.any(String),
    });
  });

  it('defaults to a 14-day window', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T12:00:00.000Z'));

    await service.runWeeklyCheck({ dryRun: true });

    expect(fetchRecentlyEndedSeries).toHaveBeenCalledWith(
      '2026-11-24',
      '2026-12-08',
      1000,
      expect.any(Function),
    );
    expect(fetchRecentlyCanceledSeries).toHaveBeenCalledWith(
      '2026-11-24',
      '2026-12-08',
      1000,
      expect.any(Function),
    );
  });

  it('uses the requested window', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T12:00:00.000Z'));

    await service.runWeeklyCheck({ sinceDays: 7, dryRun: true });

    expect(fetchRecentlyEndedSeries).toHaveBeenCalledWith(
      '2026-12-01',
      '2026-12-08',
      1000,
      expect.any(Function),
    );
    expect(fetchRecentlyCanceledSeries).toHaveBeenCalledWith(
      '2026-12-01',
      '2026-12-08',
      1000,
      expect.any(Function),
    );
  });

  it('falls back to 14 days for an invalid window', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T12:00:00.000Z'));

    await service.runWeeklyCheck({ sinceDays: 0, dryRun: true });

    expect(fetchRecentlyEndedSeries).toHaveBeenCalledWith(
      '2026-11-24',
      '2026-12-08',
      1000,
      expect.any(Function),
    );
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
      windowSince: expect.any(String),
      windowUntil: expect.any(String),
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

  it('discovers long windows in sub-window chunks', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T12:00:00.000Z'));
    fetchRecentlyEndedSeries.mockResolvedValue([]);
    fetchRecentlyCanceledSeries.mockResolvedValue([]);
    seriesFindMany.mockResolvedValue([]);

    await service.runWeeklyCheck({ sinceDays: 90, dryRun: true });

    // 90 days = 31 + 31 + 28, oldest chunk first.
    expect(
      fetchRecentlyEndedSeries.mock.calls.map((call) => call.slice(0, 3)),
    ).toEqual([
      ['2026-09-09', '2026-10-07', 1000],
      ['2026-10-07', '2026-11-07', 1000],
      ['2026-11-07', '2026-12-08', 1000],
    ]);
    expect(fetchRecentlyCanceledSeries).toHaveBeenCalledTimes(3);
  });

  it('reports admin-modal progress snapshots without terminal output', async () => {
    const snapshots: Array<{ phase: string }> = [];
    const stdoutWrite = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);

    try {
      const summary = await service.runWeeklyCheck({
        onProgress: (snapshot) => {
          snapshots.push(snapshot);
        },
      });

      expect(summary.imported).toBe(2);
      // No pretty terminal output leaks into the API server's stdout.
      expect(stdoutWrite).not.toHaveBeenCalled();
    } finally {
      stdoutWrite.mockRestore();
    }

    const phases = snapshots.map((snapshot) => snapshot.phase);
    expect(phases[0]).toBe('finding');
    expect(phases).toContain('checking');
    expect(phases).toContain('adding');
    expect(phases[phases.length - 1]).toBe('done');
    expect(snapshots[snapshots.length - 1]).toMatchObject({
      found: 3,
      alreadyKnown: 1,
      checked: 2,
      totalToCheck: 2,
      added: 2,
      review: 0,
      failed: 0,
      remaining: 0,
    });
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

describe('weeklyCheckWindows', () => {
  it('keeps short windows in one chunk', () => {
    expect(
      weeklyCheckWindows(14, new Date('2026-12-08T12:00:00.000Z')),
    ).toEqual([{ since: '2026-11-24', until: '2026-12-08' }]);
  });

  it('splits a year into 31-day chunks covering the whole window', () => {
    const windows = weeklyCheckWindows(
      365,
      new Date('2026-12-08T12:00:00.000Z'),
    );

    expect(windows).toHaveLength(12);
    expect(windows[0].since).toBe('2025-12-08');
    expect(windows[windows.length - 1].until).toBe('2026-12-08');

    for (let index = 1; index < windows.length; index += 1) {
      expect(windows[index].since).toBe(windows[index - 1].until);
    }
  });
});

describe('ImportService checkpoint and transient failures', () => {
  async function makeService(checkpointPath: string) {
    const fetchEndedSeries = vi.fn();
    const fetchRecentlyEndedSeries = vi.fn().mockResolvedValue([]);
    const fetchRecentlyCanceledSeries = vi.fn().mockResolvedValue([]);
    const fetchGoodFinishedSeries = vi.fn();
    const fetchSeriesDetailsWithCredits = vi.fn();
    const seriesFindMany = vi.fn().mockResolvedValue([]);
    const seriesUpsert = vi.fn().mockResolvedValue({ id: 1 });
    const verify = vi.fn().mockResolvedValue({ ok: true });

    const service = new ImportService(
      {
        fetchEndedSeries,
        fetchRecentlyEndedSeries,
        fetchRecentlyCanceledSeries,
        fetchGoodFinishedSeries,
        fetchSeriesDetailsWithCredits,
      } as unknown as TmdbClient,
      {
        genre: { upsert: vi.fn().mockResolvedValue({ id: 1 }) },
        network: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: 1 }),
        },
        series: {
          upsert: seriesUpsert,
          findMany: seriesFindMany,
          findUnique: vi.fn().mockResolvedValue(null),
          update: vi.fn().mockResolvedValue({}),
        },
        seriesVerdict: {
          aggregate: vi
            .fn()
            .mockResolvedValue({ _avg: { score: null }, _count: { _all: 0 } }),
        },
        episodeRating: {
          deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
          createMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
      } as unknown as PrismaService,
      new ConfigService({
        TMDB_IMPORT_LIMIT: 10,
        IMPORT_CHECKPOINT_PATH: checkpointPath,
        IMPORT_REVIEW_PATH: join(dirname(checkpointPath), 'import-review.md'),
      }),
      { verify } as unknown as ImportVerificationService,
      {
        upsertCreditsForSeries: vi.fn().mockResolvedValue(undefined),
      } as unknown as CreditsService,
      {
        hasCachedDataset: vi.fn().mockResolvedValue(true),
        loadEndYears: vi.fn().mockResolvedValue(new Map()),
        loadRatings: vi.fn().mockResolvedValue(new Map()),
        loadEpisodeRatings: vi.fn().mockResolvedValue(new Map()),
      } as unknown as ImdbDatasetsService,
    );

    return {
      service,
      fetchEndedSeries,
      fetchRecentlyEndedSeries,
      fetchRecentlyCanceledSeries,
      fetchGoodFinishedSeries,
      fetchSeriesDetailsWithCredits,
      seriesUpsert,
      verify,
    };
  }

  async function tempCheckpointPath(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'import-service-'));
    return join(dir, 'import-checkpoint.json');
  }

  it('stops cleanly on TMDB 403, checkpoints remaining ids, and resumes', async () => {
    const checkpointPath = await tempCheckpointPath();
    const { service, fetchEndedSeries, fetchSeriesDetailsWithCredits } =
      await makeService(checkpointPath);

    fetchEndedSeries.mockResolvedValue([
      makeDiscoverItem(1, 'Show 1'),
      makeDiscoverItem(2, 'Show 2'),
      makeDiscoverItem(3, 'Show 3'),
      makeDiscoverItem(4, 'Show 4'),
    ]);
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      id === 2
        ? Promise.reject(new TmdbForbiddenError('/tv/2'))
        : Promise.resolve(makeDetails(id, `Show ${id}`)),
    );

    const stopped = await service.run();

    expect(stopped.stoppedReason).toContain('403');
    expect(stopped.imported).toBe(0);
    expect(stopped.failedIds).toEqual([2]);
    expect(stopped.checkpointPath).toBe(checkpointPath);
    // Nothing reached a final disposition, so every candidate is queued.
    expect(stopped.checkpointRemaining).toBe(4);

    const checkpoint = await readCheckpoint(checkpointPath);
    expect(checkpoint?.remainingIds).toEqual([1, 2, 3, 4]);
    expect(checkpoint?.failedIds).toEqual([2]);
    expect(checkpoint?.context).toBe('import');
    // The second batch was never fetched after the 403.
    expect(fetchSeriesDetailsWithCredits).not.toHaveBeenCalledWith(4);

    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(makeDetails(id, `Show ${id}`)),
    );

    const resumed = await service.resumeCheckpoint();

    expect(resumed.imported).toBe(4);
    expect(resumed.stoppedReason).toBeUndefined();
    expect(await readCheckpoint(checkpointPath)).toBeNull();
  });

  it('queues transient TVmaze failures in the checkpoint, not the review list', async () => {
    const checkpointPath = await tempCheckpointPath();
    const { service, fetchEndedSeries, fetchSeriesDetailsWithCredits, verify } =
      await makeService(checkpointPath);

    fetchEndedSeries.mockResolvedValue([
      makeDiscoverItem(1, 'Show 1'),
      makeDiscoverItem(2, 'Show 2'),
    ]);
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(makeDetails(id, `Show ${id}`)),
    );
    verify
      .mockResolvedValueOnce({
        ok: false,
        transient: true,
        lookupError: 'TVmaze request failed: 403 Forbidden',
        issues: [{ field: 'tvmaze', tmdbValue: 'found', tvmazeValue: '403' }],
        tvmaze: null,
        omdb,
      })
      .mockResolvedValue({ ok: true });

    const summary = await service.run();

    expect(summary.imported).toBe(1);
    expect(summary.reviewListed).toBe(0);
    expect(summary.failed).toBe(1);
    expect(summary.retryQueuedIds).toEqual([1]);

    const checkpoint = await readCheckpoint(checkpointPath);
    expect(checkpoint?.remainingIds).toEqual([1]);
    expect(JSON.parse(await readFile(checkpointPath, 'utf8')).context).toBe(
      'import',
    );
  });

  it('reports fetched progress during detail fetch, pauses mid-checking, checkpoints, and resume completes', async () => {
    const checkpointPath = await tempCheckpointPath();
    const { service, fetchSeriesDetailsWithCredits } =
      await makeService(checkpointPath);
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(makeDetails(id, `Show ${id}`)),
    );

    const fetchedSnapshots: number[] = [];
    let pause = false;
    const paused = await service.importByIds([1, 2, 3, 4, 5, 6], {
      context: 'weekly',
      onSnapshot: (snapshot) => {
        fetchedSnapshots.push(snapshot.fetched ?? 0);

        if ((snapshot.fetched ?? 0) >= 3) {
          pause = true;
        }
      },
      shouldPause: () => pause,
    });

    // The fetched counter moved during the detail-fetch stage (the old
    // "stuck at 1 of 1616" bug: only failures emitted progress).
    expect(Math.max(...fetchedSnapshots)).toBe(3);
    expect(paused.paused).toBe(true);
    expect(paused.imported).toBe(0);
    expect(paused.candidatesThisRun).toBe(6);
    // Nothing reached a final disposition, so every candidate is saved.
    expect((await readCheckpoint(checkpointPath))?.remainingIds).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
    expect((await readCheckpoint(checkpointPath))?.reason).toContain('paused');

    const resumed = await service.resumeCheckpoint();

    expect(resumed.imported).toBe(6);
    expect(resumed.paused).toBeUndefined();
    expect(await readCheckpoint(checkpointPath)).toBeNull();
  });

  it('caps a deep run at maxCandidates most-popular-first and checkpoints the remainder for resume', async () => {
    const checkpointPath = await tempCheckpointPath();
    const { service, fetchRecentlyEndedSeries, fetchSeriesDetailsWithCredits } =
      await makeService(checkpointPath);
    const items = [1, 2, 3, 4, 5].map((id) => ({
      ...makeDiscoverItem(id, `Show ${id}`),
      popularity: id * 10,
    }));
    fetchRecentlyEndedSeries.mockResolvedValue(items);
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(makeDetails(id, `Show ${id}`)),
    );

    const summary = await service.runWeeklyCheck({
      sinceDays: 180,
      maxCandidates: 2,
      onProgress: () => undefined,
    });

    expect(summary.newCandidates).toBe(5);
    expect(summary.candidatesThisRun).toBe(2);
    expect(summary.deferredRemaining).toBe(3);
    expect(summary.imported).toBe(2);
    // Most popular first: 5 and 4 checked, 3/2/1 saved in that order.
    expect(
      fetchSeriesDetailsWithCredits.mock.calls.map((call) => call[0]),
    ).toEqual([5, 4]);
    expect((await readCheckpoint(checkpointPath))?.remainingIds).toEqual([
      3, 2, 1,
    ]);

    // Repeated capped resumes work through the backlog, losing nobody.
    const second = await service.resumeCheckpoint(undefined, {
      maxCandidates: 2,
    });
    expect(second.imported).toBe(2);
    expect(second.deferredRemaining).toBe(1);
    expect((await readCheckpoint(checkpointPath))?.remainingIds).toEqual([1]);

    const third = await service.resumeCheckpoint(undefined, {
      maxCandidates: 2,
    });
    expect(third.imported).toBe(1);
    expect(await readCheckpoint(checkpointPath)).toBeNull();
  });

  it('deeper search rotates backwards 180 days per run and wraps at 1950', async () => {
    // Pure window math first: fresh, mid-rotation, floor, bad cursor.
    const now = new Date('2027-01-01T12:00:00Z');
    expect(deeperSearchWindow(null, now)).toEqual({
      since: '2026-07-05',
      until: '2027-01-01',
      nextUntil: '2026-07-05',
    });
    expect(deeperSearchWindow('2026-07-05', now)).toEqual({
      since: '2026-01-06',
      until: '2026-07-05',
      nextUntil: '2026-01-06',
    });
    expect(deeperSearchWindow('1950-03-01', now)).toEqual({
      since: '1950-01-01',
      until: '1950-03-01',
      nextUntil: null,
    });
    expect(deeperSearchWindow('2999-01-01', now).until).toBe('2027-01-01');

    // Integration: two runs discover adjacent windows, cursor saved.
    const checkpointPath = await tempCheckpointPath();
    const { service, fetchRecentlyEndedSeries } =
      await makeService(checkpointPath);

    const first = await service.runWeeklyCheck({
      deeperSlice: true,
      maxCandidates: 300,
      onProgress: () => undefined,
    });
    const firstUntil = first.windowUntil as string;
    expect(first.windowSince).toBeTruthy();
    expect((await readCheckpoint(checkpointPath))?.deeperNextUntil).toBe(
      first.windowSince,
    );
    const firstWindows = fetchRecentlyEndedSeries.mock.calls.map(
      (call) => call[1] as string,
    );
    expect(firstWindows[firstWindows.length - 1]).toBe(firstUntil);

    fetchRecentlyEndedSeries.mockClear();
    const second = await service.runWeeklyCheck({
      deeperSlice: true,
      maxCandidates: 300,
      onProgress: () => undefined,
    });
    // Second run ends exactly where the first began: no gap, no
    // re-scan of the same 180 days.
    expect(second.windowUntil).toBe(first.windowSince);
    expect(second.windowSince).not.toBe(first.windowSince);
    expect((await readCheckpoint(checkpointPath))?.deeperNextUntil).toBe(
      second.windowSince,
    );
  });

  it('pausing deeper during finding does not advance the cursor', async () => {
    const checkpointPath = await tempCheckpointPath();
    const { service, fetchRecentlyEndedSeries } =
      await makeService(checkpointPath);
    let pause = false;
    fetchRecentlyEndedSeries.mockImplementation(
      (
        _since: string,
        _until: string,
        _limit: number,
        onPage?: (items: TmdbDiscoverItem[]) => void,
      ) => {
        pause = true;
        onPage?.([makeDiscoverItem(7, 'Show 7')]);
        return Promise.resolve([]);
      },
    );

    const summary = await service.runWeeklyCheck({
      deeperSlice: true,
      maxCandidates: 300,
      shouldPause: () => pause,
      onProgress: () => undefined,
    });

    expect(summary.paused).toBe(true);
    const checkpoint = await readCheckpoint(checkpointPath);
    expect(checkpoint?.remainingIds).toEqual([7]);
    // Same window next time: nothing was skipped by the pause.
    expect(checkpoint?.deeperNextUntil ?? null).toBeNull();
  });

  it('pauses during finding and checkpoints what discovery found so far', async () => {
    const checkpointPath = await tempCheckpointPath();
    const { service, fetchRecentlyEndedSeries } =
      await makeService(checkpointPath);
    let pause = false;
    fetchRecentlyEndedSeries.mockImplementation(
      (
        _since: string,
        _until: string,
        _limit: number,
        onPage?: (items: TmdbDiscoverItem[]) => void,
      ) => {
        pause = true;
        onPage?.([
          makeDiscoverItem(7, 'Show 7'),
          makeDiscoverItem(8, 'Show 8'),
        ]);
        return Promise.resolve([]);
      },
    );

    const summary = await service.runWeeklyCheck({
      sinceDays: 180,
      maxCandidates: 300,
      shouldPause: () => pause,
      onProgress: () => undefined,
    });

    expect(summary.paused).toBe(true);
    expect(summary.candidatesThisRun).toBe(0);
    expect(summary.imported).toBe(0);
    expect((await readCheckpoint(checkpointPath))?.remainingIds).toEqual([
      7, 8,
    ]);
  });

  it('queues a series whose verification times out and keeps checking the rest', async () => {
    const checkpointPath = await tempCheckpointPath();
    const { service, fetchSeriesDetailsWithCredits, verify } =
      await makeService(checkpointPath);
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(makeDetails(id, `Show ${id}`)),
    );
    verify
      .mockImplementationOnce(() => new Promise(() => undefined))
      .mockResolvedValue({ ok: true });

    const summary = await service.importByIds([1, 2], {
      context: 'weekly',
      seriesTimeoutMs: 50,
    });

    expect(summary.imported).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.retryQueuedIds).toEqual([1]);
    expect((await readCheckpoint(checkpointPath))?.remainingIds).toEqual([1]);
  });

  it('queues a series whose detail fetch times out and keeps fetching the rest', async () => {
    const checkpointPath = await tempCheckpointPath();
    const { service, fetchSeriesDetailsWithCredits } =
      await makeService(checkpointPath);
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      id === 1
        ? new Promise(() => undefined)
        : Promise.resolve(makeDetails(id, `Show ${id}`)),
    );

    const summary = await service.importByIds([1, 2], {
      context: 'weekly',
      seriesTimeoutMs: 50,
    });

    expect(summary.imported).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.failedIds).toEqual([1]);
    expect((await readCheckpoint(checkpointPath))?.remainingIds).toEqual([1]);
  });

  it('dead-letters a series after bounded retries and never re-queues it', async () => {
    const checkpointPath = await tempCheckpointPath();
    const { service, fetchSeriesDetailsWithCredits } =
      await makeService(checkpointPath);
    // Series 1 fails permanently (e.g. TMDB detail gone); 2..4 are fine.
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      id === 1
        ? Promise.reject(new Error('TMDB request failed for /tv/1: 404'))
        : Promise.resolve(makeDetails(id, `Show ${id}`)),
    );

    const first = await service.importByIds([1, 2, 3, 4], {
      context: 'import:good',
      maxCandidates: 2,
    });
    // Progress despite the failure: 2 imported, 1 saved for retry,
    // 3 and 4 deferred past the cap.
    expect(first.imported).toBe(1);
    expect(first.failed).toBe(1);
    expect((await readCheckpoint(checkpointPath))?.remainingIds).toEqual([
      1, 3, 4,
    ]);
    expect((await readCheckpoint(checkpointPath))?.attempts).toEqual({
      '1': 1,
    });

    const second = await service.resumeCheckpoint(undefined, {
      maxCandidates: 2,
    });
    expect(second.imported).toBe(1);
    expect((await readCheckpoint(checkpointPath))?.remainingIds).toEqual([
      1, 4,
    ]);
    expect((await readCheckpoint(checkpointPath))?.attempts).toEqual({
      '1': 2,
    });

    const third = await service.resumeCheckpoint(undefined, {
      maxCandidates: 2,
    });
    // Third failure exhausts the budget: 1 is dead-lettered, 4 still
    // imports, and nothing remains to resume.
    expect(third.imported).toBe(1);
    expect(third.retryDroppedIds).toEqual([1]);
    const checkpoint = await readCheckpoint(checkpointPath);
    expect(checkpoint?.remainingIds).toEqual([]);
    expect(checkpoint?.deadIds).toEqual([1]);

    // A later run skips the dead-lettered series without fetching it.
    fetchSeriesDetailsWithCredits.mockClear();
    const again = await service.importByIds([1], { context: 'import:good' });
    expect(again.imported).toBe(0);
    expect(again.failed).toBe(0);
    expect(fetchSeriesDetailsWithCredits).not.toHaveBeenCalled();
  });

  it('good sweep skips review-listed series so repeat runs advance', async () => {
    const checkpointPath = await tempCheckpointPath();
    const { service, fetchGoodFinishedSeries, fetchSeriesDetailsWithCredits } =
      await makeService(checkpointPath);
    // Series 61 already has a review entry from an earlier run; it is
    // not in the DB, so without this skip a fresh sweep would
    // rediscover it most-voted-first and re-check it every run.
    await writeFile(
      join(dirname(checkpointPath), 'import-review.md'),
      '## Good A (TMDB 61)\n\n<!-- tmdb:61 -->\n',
      'utf8',
    );
    fetchGoodFinishedSeries.mockImplementation((status: number) =>
      Promise.resolve(
        status === 3
          ? [makeDiscoverItem(61, 'Good A'), makeDiscoverItem(62, 'Good B')]
          : [],
      ),
    );
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(makeDetails(id, `Good ${id}`)),
    );

    const summary = await service.runGoodRated({
      limit: 300,
      onProgress: () => undefined,
    });

    expect(summary.newCandidates).toBe(1);
    expect(summary.imported).toBe(1);
    expect(fetchSeriesDetailsWithCredits).toHaveBeenCalledTimes(1);
    expect(fetchSeriesDetailsWithCredits).toHaveBeenCalledWith(62);
  });

  it('resume with no checkpoint is a no-op summary', async () => {
    const { service } = await makeService(await tempCheckpointPath());

    const summary = await service.resumeCheckpoint();

    expect(summary.discovered).toBe(0);
    expect(summary.imported).toBe(0);
  });

  it('admin-panel good dry run reports snapshots and writes nothing', async () => {
    const checkpointPath = await tempCheckpointPath();
    const {
      service,
      fetchGoodFinishedSeries,
      fetchSeriesDetailsWithCredits,
      seriesUpsert,
    } = await makeService(checkpointPath);
    const ended = [
      makeDiscoverItem(31, 'Good A'),
      makeDiscoverItem(32, 'Good B'),
    ];
    const canceled = [makeDiscoverItem(33, 'Good C')];
    fetchGoodFinishedSeries.mockImplementation(
      (status: number, onPage?: (items: TmdbDiscoverItem[]) => void) => {
        const items = status === 3 ? ended : canceled;
        onPage?.(items);
        return Promise.resolve(items);
      },
    );
    const phases: string[] = [];

    const summary = await service.runGoodRated({
      dryRun: true,
      limit: 2,
      onProgress: (snapshot) => phases.push(snapshot.phase),
    });

    expect(summary).toMatchObject({
      discovered: 3,
      alreadyKnown: 0,
      newCandidates: 3,
      candidatesThisRun: 2,
      deferredRemaining: 1,
      runsNeeded: 2,
      imported: 0,
    });
    expect(phases[0]).toBe('finding');
    expect(phases[phases.length - 1]).toBe('done');
    expect(fetchSeriesDetailsWithCredits).not.toHaveBeenCalled();
    expect(seriesUpsert).not.toHaveBeenCalled();
    expect(await readCheckpoint(checkpointPath)).toBeNull();
  });

  it('pausing the good sweep during finding checkpoints the exact remainder', async () => {
    const checkpointPath = await tempCheckpointPath();
    const { service, fetchGoodFinishedSeries, fetchSeriesDetailsWithCredits } =
      await makeService(checkpointPath);
    fetchGoodFinishedSeries.mockImplementation(
      (status: number, onPage?: (items: TmdbDiscoverItem[]) => void) => {
        const items =
          status === 3
            ? [makeDiscoverItem(41, 'Good A'), makeDiscoverItem(42, 'Good B')]
            : [makeDiscoverItem(43, 'Good C')];
        onPage?.(items);
        return Promise.resolve(items);
      },
    );

    const summary = await service.runGoodRated({
      limit: 300,
      onProgress: () => undefined,
      shouldPause: () => true,
    });

    expect(summary.paused).toBe(true);
    expect(summary.imported).toBe(0);
    // Paused on the first discover page: Canceled was never fetched.
    expect(fetchGoodFinishedSeries).toHaveBeenCalledTimes(1);
    const checkpoint = await readCheckpoint(checkpointPath);
    expect(checkpoint?.context).toBe('import:good');
    expect(checkpoint?.remainingIds).toEqual([41, 42]);
    expect(checkpoint?.reason).toContain('paused');

    // The same checkpoint resumes exactly those ids (panel Resume and
    // CLI --resume share it).
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(makeDetails(id, `Good ${id}`)),
    );
    const resumed = await service.resumeCheckpoint(undefined, {
      maxCandidates: 300,
    });
    expect(resumed.imported).toBe(2);
    expect(await readCheckpoint(checkpointPath)).toBeNull();
  });

  it('pausing the good sweep at checking checkpoints candidates plus deferred', async () => {
    const checkpointPath = await tempCheckpointPath();
    const { service, fetchGoodFinishedSeries, fetchSeriesDetailsWithCredits } =
      await makeService(checkpointPath);
    fetchGoodFinishedSeries.mockImplementation((status: number) =>
      Promise.resolve(
        status === 3
          ? [
              makeDiscoverItem(51, 'Good A'),
              makeDiscoverItem(52, 'Good B'),
              makeDiscoverItem(53, 'Good C'),
            ]
          : [],
      ),
    );
    let pause = false;

    const summary = await service.runGoodRated({
      limit: 2,
      onProgress: (snapshot) => {
        if (snapshot.phase === 'checking') {
          pause = true;
        }
      },
      shouldPause: () => pause,
    });

    expect(summary.paused).toBe(true);
    expect(summary.imported).toBe(0);
    expect(summary.candidatesThisRun).toBe(2);
    expect(summary.deferredRemaining).toBe(1);
    expect(fetchSeriesDetailsWithCredits).not.toHaveBeenCalled();
    const checkpoint = await readCheckpoint(checkpointPath);
    expect(checkpoint?.context).toBe('import:good');
    expect([...(checkpoint?.remainingIds ?? [])].sort()).toEqual([51, 52, 53]);

    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(makeDetails(id, `Good ${id}`)),
    );
    const resumed = await service.resumeCheckpoint(undefined, {
      maxCandidates: 2,
    });
    expect(resumed.imported).toBe(2);
    expect((await readCheckpoint(checkpointPath))?.remainingIds).toHaveLength(
      1,
    );
  });
});
