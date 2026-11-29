import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { TrailerBackfillService } from './trailer-backfill.service';
import type { TmdbClient } from './tmdb.client';

const officialTrailer = {
  id: 'trailer',
  name: 'Official Trailer',
  key: 'trailer-key',
  site: 'YouTube',
  type: 'Trailer',
  official: true,
  published_at: '2013-02-01T00:00:00.000Z',
};

describe('TrailerBackfillService', () => {
  const findMany = vi.fn();
  const update = vi.fn();
  const fetchSeriesVideos = vi.fn();

  const prisma = {
    series: {
      findMany,
      update,
    },
  } as unknown as PrismaService;

  const tmdbClient = {
    fetchSeriesVideos,
  } as unknown as TmdbClient;

  const service = new TrailerBackfillService(prisma, tmdbClient);

  beforeEach(() => {
    vi.clearAllMocks();
    findMany.mockResolvedValue([
      { id: 1, tmdbId: 1396 },
      { id: 2, tmdbId: 2000 },
    ]);
    fetchSeriesVideos.mockImplementation((tmdbId: number) =>
      Promise.resolve({
        id: tmdbId,
        results: tmdbId === 1396 ? [officialTrailer] : [],
      }),
    );
    update.mockResolvedValue({});
  });

  it('stores the official trailer and reports counts', async () => {
    const summary = await service.backfill();

    expect(summary).toEqual({
      processed: 2,
      withTrailer: 1,
      withoutTrailer: 1,
      failed: 0,
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: {
        trailerSite: 'YouTube',
        trailerKey: 'trailer-key',
        trailerType: 'Trailer',
      },
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: 2 },
      data: {
        trailerSite: null,
        trailerKey: null,
        trailerType: null,
      },
    });
  });

  it('counts failures without stopping the batch', async () => {
    fetchSeriesVideos.mockRejectedValue(new Error('TMDB request failed'));

    const summary = await service.backfill();

    expect(summary).toEqual({
      processed: 2,
      withTrailer: 0,
      withoutTrailer: 0,
      failed: 2,
    });
  });
});
