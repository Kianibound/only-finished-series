import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { SeriesService } from './series.service';
import {
  buildTop100Where,
  mapTop100Rows,
  TOP_100_LIMIT,
  TOP_100_MIN_IMDB_VOTES,
  TOP_100_MIN_TMDB_VOTES,
  TOP_100_ORDER_BY,
  TOP_100_OVERVIEW_MAX_CHARS,
  truncateTop100Overview,
  type Top100Row,
} from './top-100';

function row(overrides: Partial<Top100Row> = {}): Top100Row {
  return {
    tmdbId: 1,
    title: 'Example',
    originalTitle: 'Example',
    type: 'SERIES',
    firstAirYear: 2008,
    lastAirYear: 2013,
    seasonCount: 5,
    episodeCount: 62,
    overview: 'A great show.',
    worthScore: 9.37,
    voteAverage: 8.9,
    voteCount: 14000,
    imdbRating: 9.5,
    imdbVotes: 2000000,
    posterPath: '/poster.jpg',
    backdropPath: '/backdrop.jpg',
    genres: [{ name: 'Drama', slug: 'drama' }],
    _count: { verdicts: 3 },
    ...overrides,
  };
}

describe('Top 100 ranking rules', () => {
  it('requires finished, visible, scored series with a proven source', () => {
    expect(buildTop100Where('SERIES')).toEqual({
      type: 'SERIES',
      status: { in: ['ENDED', 'CANCELED'] },
      hidden: false,
      worthScore: { not: null },
      OR: [
        { voteCount: { gte: TOP_100_MIN_TMDB_VOTES } },
        { imdbVotes: { gte: TOP_100_MIN_IMDB_VOTES } },
      ],
    });
    expect(buildTop100Where('MINISERIES').type).toBe('MINISERIES');
  });

  it('orders by score with a deterministic tie-break chain', () => {
    expect(TOP_100_ORDER_BY).toEqual([
      { worthScore: { sort: 'desc', nulls: 'last' } },
      { imdbVotes: { sort: 'desc', nulls: 'last' } },
      { voteCount: 'desc' },
      { title: 'asc' },
      { id: 'asc' },
    ]);
  });

  it('assigns ranks in order and labels score sources', () => {
    const items = mapTop100Rows([
      row({ tmdbId: 1, title: 'Both sources' }),
      row({
        tmdbId: 2,
        title: 'TMDB only',
        imdbRating: null,
        imdbVotes: null,
        _count: { verdicts: 0 },
      }),
      row({
        tmdbId: 3,
        title: 'IMDb only',
        voteAverage: 0,
        voteCount: 0,
      }),
    ]);

    expect(items.map((item) => item.rank)).toEqual([1, 2, 3]);
    expect(items[0].sources).toEqual(['imdb', 'tmdb']);
    expect(items[0].siteScoreCount).toBe(3);
    expect(items[0].combinedVotes).toBe(2014000);
    expect(items[1].sources).toEqual(['tmdb']);
    expect(items[1].combinedVotes).toBe(14000);
    expect(items[2].sources).toEqual(['imdb']);
  });

  it('carries a truncated overview excerpt for the card', () => {
    const long = Array.from({ length: 120 }, () => 'word').join(' ');
    const items = mapTop100Rows([
      row({ tmdbId: 1, overview: long }),
      row({ tmdbId: 2, overview: '   ' }),
      row({ tmdbId: 3, overview: 'Short\n\n overview.  ' }),
    ]);

    expect(items[0].overview.length).toBeLessThanOrEqual(
      TOP_100_OVERVIEW_MAX_CHARS + 1,
    );
    expect(items[0].overview.endsWith('…')).toBe(true);
    expect(items[0].overview).not.toContain('wor…');
    expect(items[1].overview).toBe('');
    expect(items[2].overview).toBe('Short overview.');
    expect(truncateTop100Overview('x'.repeat(500))).toHaveLength(
      TOP_100_OVERVIEW_MAX_CHARS + 1,
    );
  });

  it('never ranks a scoreless series', () => {
    const items = mapTop100Rows([
      row({ tmdbId: 1, worthScore: null }),
      row({ tmdbId: 2, worthScore: 8.1 }),
    ]);

    expect(items).toHaveLength(1);
    expect(items[0].tmdbId).toBe(2);
    expect(items[0].rank).toBe(1);
  });
});

describe('SeriesService.top100', () => {
  it('queries series and miniseries separately, capped at the limit', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([row({ tmdbId: 10 })])
      .mockResolvedValueOnce([
        row({ tmdbId: 20, type: 'MINISERIES', seasonCount: 1 }),
      ]);
    const prisma = {
      series: { findMany },
    } as unknown as PrismaService;
    const service = new SeriesService(prisma);

    const result = await service.top100();

    expect(findMany).toHaveBeenCalledTimes(2);
    expect(findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({ type: 'SERIES', hidden: false }),
        orderBy: TOP_100_ORDER_BY,
        take: TOP_100_LIMIT,
      }),
    );
    expect(findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: expect.objectContaining({
          type: 'MINISERIES',
          hidden: false,
        }),
        orderBy: TOP_100_ORDER_BY,
        take: TOP_100_LIMIT,
      }),
    );
    expect(result.limit).toBe(TOP_100_LIMIT);
    expect(result.minTmdbVotes).toBe(TOP_100_MIN_TMDB_VOTES);
    expect(result.minImdbVotes).toBe(TOP_100_MIN_IMDB_VOTES);
    expect(result.series[0]).toMatchObject({ rank: 1, tmdbId: 10 });
    expect(result.miniseries[0]).toMatchObject({ rank: 1, tmdbId: 20 });
  });

  it('returns honest empty lists when nothing is eligible yet', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const prisma = {
      series: { findMany },
    } as unknown as PrismaService;
    const service = new SeriesService(prisma);

    const result = await service.top100();

    expect(result.series).toEqual([]);
    expect(result.miniseries).toEqual([]);
  });
});
