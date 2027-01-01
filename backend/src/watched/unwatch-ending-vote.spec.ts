import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { EndingVotesService } from '../ending-votes/ending-votes.service';
import { WatchedService } from './watched.service';

/**
 * End-to-end (in-memory) sync between watched marks and ending
 * votes: save/read/change, then unwatch must drop the vote from
 * the public summary while another user's vote stays untouched,
 * and the unwatched user cannot vote again.
 */
describe('unwatch removes the ending vote', () => {
  const SERIES_ID = 42;
  const TMDB_ID = 1396;
  const watched = new Set<string>(['7:42', '8:42']);
  const votes = new Map<string, Record<string, string>>();

  const prisma = {
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn(prisma),
    ),
    // lockWatchedSeries: values arrive as (userId, seriesId).
    $queryRaw: vi.fn(
      (_strings: TemplateStringsArray, userId: number, seriesId: number) =>
        Promise.resolve(
          watched.has(`${userId}:${seriesId}`) ? [{ id: 1 }] : [],
        ),
    ),
    series: {
      findUnique: vi.fn().mockResolvedValue({
        id: SERIES_ID,
        imdbRating: null,
        imdbVotes: null,
        voteAverage: 8.6,
        voteCount: 5000,
      }),
      update: vi.fn().mockResolvedValue({}),
    },
    watchedSeries: {
      deleteMany: vi.fn(({ where }: { where: { userId: number } }) => {
        const key = `${where.userId}:${SERIES_ID}`;
        const existed = watched.delete(key);
        return Promise.resolve({ count: existed ? 1 : 0 });
      }),
    },
    seriesVerdict: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      aggregate: vi
        .fn()
        .mockResolvedValue({ _avg: { score: null }, _count: { _all: 0 } }),
    },
    endingVote: {
      upsert: vi.fn(
        (args: {
          where: { userId_seriesId: { userId: number; seriesId: number } };
          create: Record<string, string>;
          update: Record<string, string>;
        }) => {
          const { userId, seriesId } = args.where.userId_seriesId;
          const key = `${userId}:${seriesId}`;
          votes.set(key, votes.has(key) ? args.update : args.create);
          return Promise.resolve({ id: 1 });
        },
      ),
      findUnique: vi.fn(
        (args: {
          where: { userId_seriesId: { userId: number; seriesId: number } };
        }) => {
          const { userId, seriesId } = args.where.userId_seriesId;
          const vote = votes.get(`${userId}:${seriesId}`);
          return Promise.resolve(
            vote
              ? {
                  ending: vote.ending,
                  satisfaction: vote.satisfaction,
                  worthIt: vote.worthIt,
                }
              : null,
          );
        },
      ),
      deleteMany: vi.fn(({ where }: { where: { userId: number } }) => {
        const existed = votes.delete(`${where.userId}:${SERIES_ID}`);
        return Promise.resolve({ count: existed ? 1 : 0 });
      }),
      groupBy: vi.fn(() =>
        Promise.resolve(
          [...votes.values()].map((vote) => ({
            ending: vote.ending,
            satisfaction: vote.satisfaction,
            worthIt: vote.worthIt,
            _count: { _all: 1 },
          })),
        ),
      ),
    },
  } as unknown as PrismaService;

  const endingVotes = new EndingVotesService(prisma);
  const watchedService = new WatchedService(prisma);
  const answers = {
    ending: 'CLOSED',
    satisfaction: 'SATISFIED',
    worthIt: 'YES',
  } as const;

  it('save, change, unwatch: summary drops, other user untouched', async () => {
    await endingVotes.save(7, TMDB_ID, { ...answers });
    await endingVotes.save(8, TMDB_ID, { ...answers });
    await expect(endingVotes.summary(TMDB_ID)).resolves.toMatchObject({
      count: 2,
    });

    // Changing a vote does not double-count.
    await endingVotes.save(7, TMDB_ID, {
      ending: 'OPEN',
      satisfaction: 'MIXED',
      worthIt: 'MAYBE',
    });
    await expect(endingVotes.summary(TMDB_ID)).resolves.toMatchObject({
      count: 2,
    });
    await expect(endingVotes.getMine(7, TMDB_ID)).resolves.toEqual({
      vote: { ending: 'OPEN', satisfaction: 'MIXED', worthIt: 'MAYBE' },
    });

    await watchedService.remove(7, TMDB_ID);

    await expect(endingVotes.summary(TMDB_ID)).resolves.toMatchObject({
      count: 1,
    });
    await expect(endingVotes.getMine(7, TMDB_ID)).resolves.toEqual({
      vote: null,
    });
    // The other user's vote is untouched.
    await expect(endingVotes.getMine(8, TMDB_ID)).resolves.toEqual({
      vote: { ...answers },
    });

    // And the unwatched user cannot vote again (ownership negative).
    await expect(
      endingVotes.save(7, TMDB_ID, { ...answers }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(endingVotes.summary(TMDB_ID)).resolves.toMatchObject({
      count: 1,
    });
  });
});
