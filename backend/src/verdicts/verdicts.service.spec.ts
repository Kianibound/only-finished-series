import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { VerdictsService } from './verdicts.service';

describe('VerdictsService', () => {
  const seriesFindUnique = vi.fn();
  const watchedFindUnique = vi.fn();
  const verdictUpsert = vi.fn();
  const verdictFindUnique = vi.fn();
  const verdictDeleteMany = vi.fn();
  const verdictAggregate = vi.fn();

  const prisma = {
    series: {
      findUnique: seriesFindUnique,
    },
    watchedSeries: {
      findUnique: watchedFindUnique,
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
  });

  it('saves a score for a watched series', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    watchedFindUnique.mockResolvedValue({ id: 1 });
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
    watchedFindUnique.mockResolvedValue(null);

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

  it('hides the average below 10 scores but still reports the count', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    verdictAggregate.mockResolvedValue({
      _avg: { score: 7.84 },
      _count: { _all: 9 },
    });

    await expect(service.stats(1396)).resolves.toEqual({
      average: null,
      count: 9,
    });
  });

  it('shows the rounded average with the count at 10 scores', async () => {
    seriesFindUnique.mockResolvedValue({ id: 42 });
    verdictAggregate.mockResolvedValue({
      _avg: { score: 7.84 },
      _count: { _all: 10 },
    });

    await expect(service.stats(1396)).resolves.toEqual({
      average: 7.8,
      count: 10,
    });
  });

  it('returns 404 for community stats of an unknown series', async () => {
    seriesFindUnique.mockResolvedValue(null);

    await expect(service.stats(999999)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
