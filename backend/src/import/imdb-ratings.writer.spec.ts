import { describe, expect, it, vi } from 'vitest';
import {
  applyImdbRatings,
  type ImdbRatingsPrisma,
} from './imdb-ratings.writer';
import type { ImdbDatasetsService } from './imdb-datasets.service';

function makePrisma() {
  const seriesUpdate = vi.fn().mockResolvedValue({});
  const episodeDeleteMany = vi.fn().mockResolvedValue({ count: 0 });
  const episodeCreateMany = vi.fn().mockResolvedValue({ count: 2 });
  const prisma = {
    series: {
      findUnique: vi.fn().mockResolvedValue({
        imdbRating: 9.5,
        imdbVotes: 2000000,
        voteAverage: 8.9,
        voteCount: 14000,
      }),
      update: seriesUpdate,
    },
    seriesVerdict: {
      aggregate: vi.fn().mockResolvedValue({
        _avg: { score: null },
        _count: { _all: 0 },
      }),
    },
    episodeRating: {
      deleteMany: episodeDeleteMany,
      createMany: episodeCreateMany,
    },
  } as unknown as ImdbRatingsPrisma;

  return { prisma, seriesUpdate, episodeDeleteMany, episodeCreateMany };
}

describe('applyImdbRatings', () => {
  it('stores series + episode ratings and recomputes the score', async () => {
    const { prisma, seriesUpdate, episodeCreateMany } = makePrisma();
    const datasets = {
      hasCachedDataset: vi.fn().mockResolvedValue(true),
      loadRatings: vi
        .fn()
        .mockResolvedValue(
          new Map([['tt0903747', { rating: 9.5, votes: 2000000 }]]),
        ),
      loadEpisodeRatings: vi.fn().mockResolvedValue(
        new Map([
          [
            'tt0903747',
            [
              { seasonNumber: 1, episodeNumber: 1, rating: 8.1, votes: 1000 },
              { seasonNumber: 1, episodeNumber: 2, rating: 8.4, votes: 900 },
            ],
          ],
        ]),
      ),
    } as unknown as ImdbDatasetsService;

    const result = await applyImdbRatings(prisma, datasets, [
      { id: 42, imdbId: 'tt0903747' },
      { id: 43, imdbId: null },
    ]);

    expect(result).toEqual({
      withImdbId: 1,
      withRating: 1,
      withEpisodes: 1,
      episodeRows: 2,
      ratingsDataset: true,
      episodeDataset: true,
    });
    expect(seriesUpdate).toHaveBeenCalledWith({
      where: { id: 42 },
      data: { imdbRating: 9.5, imdbVotes: 2000000 },
    });
    expect(episodeCreateMany).toHaveBeenCalledWith({
      data: [
        {
          seriesId: 42,
          seasonNumber: 1,
          episodeNumber: 1,
          rating: 8.1,
          votes: 1000,
        },
        {
          seriesId: 42,
          seasonNumber: 1,
          episodeNumber: 2,
          rating: 8.4,
          votes: 900,
        },
      ],
      skipDuplicates: true,
    });
    // Recompute ran for both targets (score update writes).
    const scoreWrites = seriesUpdate.mock.calls.filter(
      (call) => 'worthScore' in (call[0] as { data: object }).data,
    );
    expect(scoreWrites).toHaveLength(2);
  });

  it('skips missing datasets but still recomputes scores', async () => {
    const { prisma, seriesUpdate, episodeCreateMany } = makePrisma();
    const loadRatings = vi.fn();
    const datasets = {
      hasCachedDataset: vi.fn().mockResolvedValue(false),
      loadRatings,
      loadEpisodeRatings: vi.fn(),
    } as unknown as ImdbDatasetsService;

    const result = await applyImdbRatings(prisma, datasets, [
      { id: 42, imdbId: 'tt0903747' },
    ]);

    expect(result.ratingsDataset).toBe(false);
    expect(result.withRating).toBe(0);
    expect(loadRatings).not.toHaveBeenCalled();
    expect(episodeCreateMany).not.toHaveBeenCalled();
    expect(seriesUpdate).toHaveBeenCalledWith({
      where: { id: 42 },
      data: {
        externalScore: expect.closeTo(9.37, 2),
        worthScore: expect.closeTo(9.37, 2),
      },
    });
  });

  it('downloads missing datasets only when asked', async () => {
    const { prisma } = makePrisma();
    const ensureDataset = vi.fn().mockResolvedValue(undefined);
    const datasets = {
      ensureDataset,
      hasCachedDataset: vi.fn().mockResolvedValue(true),
      loadRatings: vi.fn().mockResolvedValue(new Map()),
      loadEpisodeRatings: vi.fn().mockResolvedValue(new Map()),
    } as unknown as ImdbDatasetsService;

    await applyImdbRatings(prisma, datasets, [{ id: 42, imdbId: 'tt1' }], {
      downloadMissing: true,
    });

    expect(ensureDataset).toHaveBeenCalledWith('ratings', { force: false });
    expect(ensureDataset).toHaveBeenCalledWith('episode', { force: false });
  });
});
