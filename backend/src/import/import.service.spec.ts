import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { ImportService } from './import.service';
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

  const configService = new ConfigService({
    TMDB_IMPORT_LIMIT: 2,
  });

  const service = new ImportService(
    tmdbClient,
    prisma,
    configService,
    verificationService,
    creditsService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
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
    });
    expect(verify).toHaveBeenCalledTimes(2);
    expect(seriesUpsert).toHaveBeenCalledTimes(1);
    expect(seriesUpsert.mock.calls[0]?.[0]).toMatchObject({
      where: { tmdbId: 2 },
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
