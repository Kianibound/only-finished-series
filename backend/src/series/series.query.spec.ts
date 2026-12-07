import { describe, expect, it } from 'vitest';
import { buildSeriesOrderBy, buildSeriesWhere } from './series.query';

describe('buildSeriesWhere', () => {
  it('always restricts results to ended or canceled series', () => {
    expect(buildSeriesWhere({})).toEqual({
      hidden: false,
      status: { in: ['ENDED', 'CANCELED'] },
    });
  });

  it('maps search and all filters', () => {
    const where = buildSeriesWhere({
      q: 'breaking',
      genre: ['drama', 'crime'],
      network: ['amc'],
      type: 'SERIES',
      year: 2008,
      minRating: 8.5,
    });

    expect(where).toMatchObject({
      status: { in: ['ENDED', 'CANCELED'] },
      type: 'SERIES',
      firstAirYear: 2008,
      voteAverage: { gte: 8.5 },
      genres: { some: { slug: { in: ['drama', 'crime'] } } },
      networks: { some: { slug: { in: ['amc'] } } },
    });
    expect(where.OR).toHaveLength(3);
    expect(where.OR?.[0]).toEqual({
      title: { contains: 'breaking', mode: 'insensitive' },
    });
    expect(where.OR?.[1]).toEqual({
      originalTitle: { contains: 'breaking', mode: 'insensitive' },
    });
    expect(where.OR?.[2]).toEqual({
      persianTitle: { contains: 'breaking', mode: 'insensitive' },
    });
  });

  it('maps minVotes and maxVotes to the vote count range', () => {
    expect(buildSeriesWhere({ minVotes: 500 })).toMatchObject({
      voteCount: { gte: 500 },
    });
    expect(buildSeriesWhere({ maxVotes: 499 })).toMatchObject({
      voteCount: { lte: 499 },
    });
    expect(buildSeriesWhere({ minVotes: 100, maxVotes: 499 })).toMatchObject({
      voteCount: { gte: 100, lte: 499 },
    });
  });

  it('omits optional filters when absent', () => {
    const where = buildSeriesWhere({ q: '   ' });

    expect(where.OR).toBeUndefined();
    expect(where.type).toBeUndefined();
    expect(where.firstAirYear).toBeUndefined();
    expect(where.voteAverage).toBeUndefined();
    expect(where.voteCount).toBeUndefined();
    expect(where.genres).toBeUndefined();
    expect(where.networks).toBeUndefined();
  });

  it('filters anime as Japanese animation', () => {
    const where = buildSeriesWhere({ genre: ['anime'] });

    expect(where.AND).toEqual([
      { genres: { some: { slug: 'animation' } } },
      { OR: [{ originalLanguage: 'ja' }, { originCountry: 'JP' }] },
    ]);
    expect(where.genres).toBeUndefined();
  });

  it('filters Animation as animation without Japanese origin', () => {
    const where = buildSeriesWhere({ genre: ['animation'] });

    expect(where.AND).toEqual([
      { genres: { some: { slug: 'animation' } } },
      {
        AND: [
          {
            OR: [
              { originalLanguage: { not: 'ja' } },
              { originalLanguage: null },
            ],
          },
          {
            OR: [{ originCountry: { not: 'JP' } }, { originCountry: null }],
          },
        ],
      },
    ]);
  });

  it('lets anime win when both anime and animation are requested', () => {
    const where = buildSeriesWhere({ genre: ['anime', 'animation'] });

    expect(where.AND).toEqual([
      { genres: { some: { slug: 'animation' } } },
      { OR: [{ originalLanguage: 'ja' }, { originCountry: 'JP' }] },
    ]);
  });

  it('combines anime with other genres', () => {
    const where = buildSeriesWhere({ genre: ['anime', 'drama'] });

    expect(where.AND).toEqual([
      { genres: { some: { slug: { in: ['drama'] } } } },
      { genres: { some: { slug: 'animation' } } },
      { OR: [{ originalLanguage: 'ja' }, { originCountry: 'JP' }] },
    ]);
  });
});

describe('buildSeriesOrderBy', () => {
  it('sorts by popularity by default', () => {
    expect(buildSeriesOrderBy()).toEqual([
      { voteCount: 'desc' },
      { voteAverage: 'desc' },
      { id: 'asc' },
    ]);
  });

  it('sorts by rating', () => {
    expect(buildSeriesOrderBy('rating')).toEqual([
      { voteAverage: 'desc' },
      { voteCount: 'desc' },
      { id: 'asc' },
    ]);
  });

  it('sorts by rating ascending', () => {
    expect(buildSeriesOrderBy('rating-asc')).toEqual([
      { voteAverage: 'asc' },
      { voteCount: 'desc' },
      { id: 'asc' },
    ]);
  });

  it('sorts newest and oldest by first air year with nulls last', () => {
    expect(buildSeriesOrderBy('newest')).toEqual([
      { firstAirYear: { sort: 'desc', nulls: 'last' } },
      { tmdbId: 'desc' },
    ]);
    expect(buildSeriesOrderBy('oldest')).toEqual([
      { firstAirYear: { sort: 'asc', nulls: 'last' } },
      { tmdbId: 'asc' },
    ]);
  });
});
