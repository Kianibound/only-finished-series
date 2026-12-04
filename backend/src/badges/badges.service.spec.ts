import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { ALL_BADGES } from './badge-rules';
import { BadgesService } from './badges.service';

function watched(
  overrides: {
    type?: 'SERIES' | 'MINISERIES';
    originalLanguage?: string | null;
    originCountry?: string | null;
    firstAirYear?: number | null;
    episodeCount?: number;
    episodeRuntime?: number | null;
    genres?: string[];
  } = {},
) {
  return {
    series: {
      type: overrides.type ?? 'SERIES',
      originalLanguage: overrides.originalLanguage ?? 'en',
      originCountry: overrides.originCountry ?? 'US',
      firstAirYear: overrides.firstAirYear ?? 2000,
      episodeCount: overrides.episodeCount ?? 10,
      episodeRuntime:
        overrides.episodeRuntime === undefined ? 60 : overrides.episodeRuntime,
      genres: (overrides.genres ?? ['drama']).map((slug) => ({ slug })),
    },
  };
}

describe('BadgesService', () => {
  const watchedFindMany = vi.fn();
  const badgeCreateMany = vi.fn();
  const badgeFindMany = vi.fn();
  const commentCount = vi.fn();
  const verdictCount = vi.fn();
  const puzzleCount = vi.fn();
  const shareCount = vi.fn();
  const watchlistCount = vi.fn();

  const prisma = {
    watchedSeries: { findMany: watchedFindMany },
    userBadge: { createMany: badgeCreateMany, findMany: badgeFindMany },
    comment: { count: commentCount },
    seriesVerdict: { count: verdictCount },
    puzzleAttempt: { count: puzzleCount },
    shareEvent: { count: shareCount },
    watchlistItem: { count: watchlistCount },
  } as unknown as PrismaService;

  const service = new BadgesService(prisma);

  function awardedKeys(): string[] {
    const call = badgeCreateMany.mock.calls.at(-1)?.[0] as
      { data: Array<{ badgeKey: string }> } | undefined;

    return call?.data.map((row) => row.badgeKey) ?? [];
  }

  beforeEach(() => {
    vi.clearAllMocks();
    watchedFindMany.mockResolvedValue([]);
    badgeCreateMany.mockResolvedValue({ count: 0 });
    badgeFindMany.mockResolvedValue([]);
    commentCount.mockResolvedValue(0);
    verdictCount.mockResolvedValue(0);
    puzzleCount.mockResolvedValue(0);
    shareCount.mockResolvedValue(0);
    watchlistCount.mockResolvedValue(0);
  });

  it('awards the first-ending badge on the first watched mark', async () => {
    watchedFindMany.mockResolvedValue([watched()]);

    await service.recheckWatched(7);

    expect(badgeCreateMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([{ userId: 7, badgeKey: 'first-ending' }]),
      skipDuplicates: true,
    });
    expect(awardedKeys()).not.toContain('watched-10');
  });

  it('awards count, hours, firsts and variety badges together', async () => {
    watchedFindMany.mockResolvedValue(
      Array.from({ length: 10 }, (_, index) =>
        watched({
          genres:
            index === 0 ? ['animation', 'genre-0'] : [`genre-${index % 5}`],
          originalLanguage: index === 0 ? 'ja' : 'en',
          type: index === 1 ? 'MINISERIES' : 'SERIES',
          firstAirYear: index === 2 ? 1994 : 2000,
          episodeCount: 3,
        }),
      ),
    );

    await service.recheckWatched(7);
    const keys = awardedKeys();

    expect(keys).toEqual(
      expect.arrayContaining([
        'first-ending',
        'watched-10',
        'hours-10',
        'first-anime',
        'first-miniseries',
        'first-90s',
        'genre-5',
      ]),
    );
    expect(keys).not.toContain('watched-25');
    expect(keys).not.toContain('hours-100');
  });

  it('does not award first-anime for Japanese live-action', async () => {
    watchedFindMany.mockResolvedValue([
      watched({
        originalLanguage: 'ja',
        originCountry: 'JP',
        genres: ['drama'],
      }),
    ]);

    await service.recheckWatched(7);

    expect(awardedKeys()).not.toContain('first-anime');
  });

  it('awards first-anime for Japanese Animation', async () => {
    watchedFindMany.mockResolvedValue([
      watched({
        originalLanguage: 'ja',
        originCountry: 'JP',
        genres: ['animation'],
      }),
    ]);

    await service.recheckWatched(7);

    expect(awardedKeys()).toContain('first-anime');
  });

  it('awards first-anime for JP-origin Animation without Japanese audio', async () => {
    watchedFindMany.mockResolvedValue([
      watched({
        originalLanguage: 'en',
        originCountry: 'JP',
        genres: ['animation'],
      }),
    ]);

    await service.recheckWatched(7);

    expect(awardedKeys()).toContain('first-anime');
  });

  it('awards comment badges and the first-comment milestone', async () => {
    commentCount.mockResolvedValue(10);

    await service.recheckComments(7);

    expect(awardedKeys()).toEqual(
      expect.arrayContaining([
        'first-comment',
        'comments-bronze',
        'comments-silver',
      ]),
    );
    expect(awardedKeys()).not.toContain('comments-gold');
  });

  it('awards score tiers from verdict counts', async () => {
    verdictCount.mockResolvedValue(1);

    await service.recheckScores(7);

    expect(awardedKeys()).toEqual(['scores-bronze']);
  });

  it('awards puzzle tiers from finished attempts only', async () => {
    puzzleCount.mockResolvedValue(25);

    await service.recheckPuzzles(7);

    expect(puzzleCount).toHaveBeenCalledWith({
      where: { userId: 7, finishedAt: { not: null } },
    });
    expect(awardedKeys()).toEqual([
      'puzzles-bronze',
      'puzzles-silver',
      'puzzles-gold',
    ]);
  });

  it('awards share tiers from share events', async () => {
    shareCount.mockResolvedValue(10);

    await service.recheckShares(7);

    expect(awardedKeys()).toEqual(['shares-bronze', 'shares-silver']);
  });

  it('awards the first-watchlist badge', async () => {
    watchlistCount.mockResolvedValue(1);

    await service.recheckWatchlist(7);

    expect(awardedKeys()).toEqual(['first-watchlist']);
  });

  it('backfills all earned badges and lists definitions with progress', async () => {
    watchedFindMany.mockResolvedValue([watched(), watched(), watched()]);
    commentCount.mockResolvedValue(1);
    badgeFindMany.mockResolvedValue([
      { badgeKey: 'first-ending', earnedAt: new Date('2026-12-04T10:00:00Z') },
      {
        badgeKey: 'comments-bronze',
        earnedAt: new Date('2026-12-04T10:00:00Z'),
      },
    ]);

    const badges = await service.list(7);

    expect(badges).toHaveLength(ALL_BADGES.length);
    expect(badges.find((badge) => badge.key === 'first-ending')).toMatchObject({
      earnedAt: '2026-12-04T10:00:00.000Z',
      progress: 3,
    });
    expect(badges.find((badge) => badge.key === 'watched-10')).toMatchObject({
      earnedAt: null,
      progress: 3,
    });
    expect(awardedKeys()).toEqual(
      expect.arrayContaining(['first-ending', 'first-comment']),
    );
  });

  it('never deletes badges when progress drops', async () => {
    watchedFindMany.mockResolvedValue([]);
    commentCount.mockResolvedValue(0);
    badgeFindMany.mockResolvedValue([
      { badgeKey: 'first-ending', earnedAt: new Date('2026-12-04T10:00:00Z') },
    ]);

    const badges = await service.list(7);

    expect(badges.find((badge) => badge.key === 'first-ending')?.earnedAt).toBe(
      '2026-12-04T10:00:00.000Z',
    );
    expect(badgeCreateMany).not.toHaveBeenCalled();
  });
});
