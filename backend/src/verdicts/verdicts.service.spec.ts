import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { VerdictsService } from './verdicts.service';

describe('VerdictsService', () => {
  const seriesFindUnique = vi.fn();
  const queryRaw = vi.fn();
  const verdictUpsert = vi.fn();
  const verdictFindUnique = vi.fn();
  const verdictDeleteMany = vi.fn();
  const verdictAggregate = vi.fn();
  const seriesUpdate = vi.fn();

  const prisma = {
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn(prisma),
    ),
    $queryRaw: queryRaw,
    series: {
      findUnique: seriesFindUnique,
      update: seriesUpdate,
    },
    seriesVerdict: {
      upsert: verdictUpsert,
      findUnique: verdictFindUnique,
      deleteMany: verdictDeleteMany,
      aggregate: verdictAggregate,
    },
  } as unknown as PrismaService;

  const service = new VerdictsService(prisma);

  beforeEach(() => {
    vi.clearAllMocks();
    // Worth-score recompute after save/remove reads these.
    seriesUpdate.mockResolvedValue({});
    verdictAggregate.mockResolvedValue({
      _avg: { score: null },
      _count: { _all: 0 },
    });
  });

  it('saves a score for a watched series', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    queryRaw.mockResolvedValue([{ id: 1 }]);
    verdictUpsert.mockResolvedValue({ score: 8 });

    const result = await service.save(7, 1396, 8);

    expect(verdictUpsert).toHaveBeenCalledWith({
      where: { userId_seriesId: { userId: 7, seriesId: 42 } },
      create: { userId: 7, seriesId: 42, score: 8 },
      update: { score: 8 },
      select: { score: true },
    });
    expect(result).toEqual({ score: 8 });
  });

  it('rejects scoring a series the caller has not marked watched', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    queryRaw.mockResolvedValue([]);

    await expect(service.save(7, 1396, 8)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(verdictUpsert).not.toHaveBeenCalled();
  });

  it('returns 404 when scoring a series that does not exist', async () => {
    seriesFindUnique.mockResolvedValue(null);

    await expect(service.save(7, 999999, 8)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('returns the caller own score or null', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    verdictFindUnique.mockResolvedValue({ score: 9 });

    await expect(service.getMine(7, 1396)).resolves.toEqual({ score: 9 });

    verdictFindUnique.mockResolvedValue(null);
    await expect(service.getMine(7, 1396)).resolves.toEqual({ score: null });
  });

  it('deletes the caller own score', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    verdictDeleteMany.mockResolvedValue({ count: 1 });

    const result = await service.remove(7, 1396);

    expect(verdictDeleteMany).toHaveBeenCalledWith({
      where: { userId: 7, seriesId: 42 },
    });
    expect(result).toEqual({ success: true });
  });

  it('returns 404 when deleting a score that does not exist', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    verdictDeleteMany.mockResolvedValue({ count: 0 });

    await expect(service.remove(7, 1396)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('blends external data with site votes from the first vote', async () => {
    seriesFindUnique.mockResolvedValue({
      id: 42,
      imdbRating: 9.5,
      imdbVotes: 2000000,
      voteAverage: 8.9,
      voteCount: 14000,
    });
    verdictAggregate.mockResolvedValue({
      _avg: { score: 9 },
      _count: { _all: 3 },
    });

    await expect(service.stats(1396)).resolves.toEqual({
      score: 9.3,
      externalScore: 9.4,
      sources: ['imdb', 'tmdb'],
      imdbRating: 9.5,
      imdbVotes: 2000000,
      tmdbRating: 8.9,
      tmdbVotes: 14000,
      average: 9,
      count: 3,
    });
  });

  it('scores from TMDB alone before the IMDb backfill runs', async () => {
    seriesFindUnique.mockResolvedValue({
      id: 42,
      imdbRating: null,
      imdbVotes: null,
      voteAverage: 8.6,
      voteCount: 5000,
    });
    verdictAggregate.mockResolvedValue({
      _avg: { score: null },
      _count: { _all: 0 },
    });

    const stats = await service.stats(1396);

    expect(stats.sources).toEqual(['tmdb']);
    expect(stats.score).toBe(8.5);
    expect(stats.average).toBeNull();
    expect(stats.count).toBe(0);
  });

  it('reports no score when there is no rating data at all', async () => {
    seriesFindUnique.mockResolvedValue({
      id: 42,
      imdbRating: null,
      imdbVotes: null,
      voteAverage: 0,
      voteCount: 0,
    });
    verdictAggregate.mockResolvedValue({
      _avg: { score: null },
      _count: { _all: 0 },
    });

    const stats = await service.stats(1396);

    expect(stats.score).toBeNull();
    expect(stats.externalScore).toBeNull();
    expect(stats.sources).toEqual([]);
  });

  it('returns 404 for community stats of an unknown series', async () => {
    seriesFindUnique.mockResolvedValue(null);

    await expect(service.stats(999999)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
