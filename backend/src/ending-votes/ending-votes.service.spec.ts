import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { EndingVotesService } from './ending-votes.service';

describe('EndingVotesService', () => {
  const seriesFindUnique = vi.fn();
  const queryRaw = vi.fn();
  const voteUpsert = vi.fn();
  const voteFindUnique = vi.fn();
  const voteDeleteMany = vi.fn();
  const voteGroupBy = vi.fn();

  const prisma = {
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn(prisma),
    ),
    $queryRaw: queryRaw,
    series: { findUnique: seriesFindUnique },
    endingVote: {
      upsert: voteUpsert,
      findUnique: voteFindUnique,
      deleteMany: voteDeleteMany,
      groupBy: voteGroupBy,
    },
  } as unknown as PrismaService;

  const service = new EndingVotesService(prisma);
  const answers = {
    ending: 'CLOSED',
    satisfaction: 'SATISFIED',
    worthIt: 'YES',
  } as const;

  beforeEach(() => {
    vi.clearAllMocks();
    seriesFindUnique.mockResolvedValue({ id: 42 });
    voteGroupBy.mockResolvedValue([]);
  });

  it('saves a vote for a watched series and returns the summary', async () => {
    queryRaw.mockResolvedValue([{ id: 1 }]);
    voteUpsert.mockResolvedValue({ id: 5 });
    voteGroupBy.mockResolvedValue([{ ...answers, _count: { _all: 1 } }]);

    const result = await service.save(7, 1396, { ...answers });

    expect(voteUpsert).toHaveBeenCalledWith({
      where: { userId_seriesId: { userId: 7, seriesId: 42 } },
      create: { userId: 7, seriesId: 42, ...answers },
      update: { ...answers },
      select: { id: true },
    });
    expect(result).toEqual({
      count: 1,
      threshold: 10,
      percentages: null,
      sentence: null,
    });
  });

  it('save-then-read: the first vote is counted immediately', async () => {
    // Regression (2027-01-01): saving showed success but the count
    // still read as nobody having voted. The write path must be
    // visible to the very next summary read, starting from zero.
    queryRaw.mockResolvedValue([{ id: 1 }]);
    const stored = new Map<string, typeof answers>();
    voteUpsert.mockImplementation(
      (args: {
        where: { userId_seriesId: { userId: number; seriesId: number } };
        create: typeof answers;
        update: typeof answers;
      }) => {
        const key = `${args.where.userId_seriesId.userId}:${args.where.userId_seriesId.seriesId}`;
        stored.set(key, stored.has(key) ? args.update : args.create);
        return Promise.resolve({ id: 5 });
      },
    );
    voteGroupBy.mockImplementation(() =>
      Promise.resolve(
        [...stored.values()].map((vote) => ({
          ...vote,
          _count: { _all: 1 },
        })),
      ),
    );

    await expect(service.summary(1396)).resolves.toMatchObject({ count: 0 });
    const saved = await service.save(7, 1396, { ...answers });
    expect(saved.count).toBe(1);
    await expect(service.summary(1396)).resolves.toMatchObject({ count: 1 });

    // Changing the vote keeps the count at one, never double-counts.
    const changed = await service.save(7, 1396, {
      ending: 'OPEN',
      satisfaction: 'MIXED',
      worthIt: 'MAYBE',
    });
    expect(changed.count).toBe(1);
  });

  it('edits the existing vote on a second save (upsert, one per user)', async () => {
    queryRaw.mockResolvedValue([{ id: 1 }]);
    voteUpsert.mockResolvedValue({ id: 5 });

    await service.save(7, 1396, {
      ending: 'OPEN',
      satisfaction: 'MIXED',
      worthIt: 'MAYBE',
    });

    expect(voteUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_seriesId: { userId: 7, seriesId: 42 } },
        update: {
          ending: 'OPEN',
          satisfaction: 'MIXED',
          worthIt: 'MAYBE',
        },
      }),
    );
  });

  it('rejects voting on a series the caller has not marked watched', async () => {
    queryRaw.mockResolvedValue([]);

    await expect(service.save(7, 1396, { ...answers })).rejects.toThrow(
      new ForbiddenException(
        'Mark the series as watched before voting on the ending',
      ),
    );
    expect(voteUpsert).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown series on every route', async () => {
    seriesFindUnique.mockResolvedValue(null);

    await expect(service.summary(999999)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.getMine(7, 999999)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.save(7, 999999, { ...answers }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.remove(7, 999999)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('returns the caller own vote or null', async () => {
    voteFindUnique.mockResolvedValue({ ...answers });
    await expect(service.getMine(7, 1396)).resolves.toEqual({
      vote: { ...answers },
    });

    voteFindUnique.mockResolvedValue(null);
    await expect(service.getMine(7, 1396)).resolves.toEqual({ vote: null });
  });

  it('deletes the caller own vote', async () => {
    voteDeleteMany.mockResolvedValue({ count: 1 });

    await expect(service.remove(7, 1396)).resolves.toEqual({
      success: true,
    });
    expect(voteDeleteMany).toHaveBeenCalledWith({
      where: { userId: 7, seriesId: 42 },
    });
  });

  it('returns 404 when deleting a vote that does not exist', async () => {
    voteDeleteMany.mockResolvedValue({ count: 0 });

    await expect(service.remove(7, 1396)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('cannot delete another user vote (scoped to the caller)', async () => {
    voteDeleteMany.mockResolvedValue({ count: 0 });

    await expect(service.remove(8, 1396)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(voteDeleteMany).toHaveBeenCalledWith({
      where: { userId: 8, seriesId: 42 },
    });
  });

  it('aggregates the public summary with one groupBy', async () => {
    voteGroupBy.mockResolvedValue([{ ...answers, _count: { _all: 12 } }]);

    const summary = await service.summary(1396);

    expect(voteGroupBy).toHaveBeenCalledTimes(1);
    expect(voteGroupBy).toHaveBeenCalledWith({
      by: ['ending', 'satisfaction', 'worthIt'],
      where: { seriesId: 42 },
      _count: { _all: true },
    });
    expect(summary.count).toBe(12);
    expect(summary.percentages?.closed).toBe(100);
  });
});
