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
      worthScore: { gte: 8.5 },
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
    expect(where.worthScore).toBeUndefined();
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

  it('filters British series by GB origin country only', () => {
    const where = buildSeriesWhere({ region: 'british' });

    expect(where.AND).toEqual([{ originCountry: 'GB' }]);
  });

  it('filters European series by continental origin country, excluding GB', () => {
    const where = buildSeriesWhere({ region: 'european' });

    expect(where.AND).toEqual([
      {
        originCountry: {
          in: [
            'FR',
            'DE',
            'ES',
            'IT',
            'SE',
            'DK',
            'NO',
            'FI',
            'NL',
            'BE',
            'AT',
            'CH',
            'PL',
            'CZ',
            'GR',
            'PT',
            'IE',
            'HU',
          ],
        },
      },
    ]);
  });

  it('filters Korean series by country or language', () => {
    const where = buildSeriesWhere({ region: 'korean' });

    expect(where.AND).toEqual([
      { OR: [{ originCountry: 'KR' }, { originalLanguage: 'ko' }] },
    ]);
  });

  it('filters Japanese series as live-action only, excluding animation', () => {
    const where = buildSeriesWhere({ region: 'japanese' });

    expect(where.AND).toEqual([
      {
        AND: [
          { OR: [{ originCountry: 'JP' }, { originalLanguage: 'ja' }] },
          { genres: { none: { slug: 'animation' } } },
        ],
      },
    ]);
  });

  it('filters Turkish series by country or language', () => {
    const where = buildSeriesWhere({ region: 'turkish' });

    expect(where.AND).toEqual([
      { OR: [{ originCountry: 'TR' }, { originalLanguage: 'tr' }] },
    ]);
  });

  it('combines region with a plain genre filter', () => {
    const where = buildSeriesWhere({ region: 'korean', genre: ['drama'] });

    expect(where.AND).toEqual([
      { OR: [{ originCountry: 'KR' }, { originalLanguage: 'ko' }] },
    ]);
    expect(where.genres).toEqual({ some: { slug: { in: ['drama'] } } });
  });

  it('combines region with the anime genre filter without clobbering', () => {
    const where = buildSeriesWhere({ region: 'british', genre: ['anime'] });

    expect(where.AND).toEqual([
      { genres: { some: { slug: 'animation' } } },
      { OR: [{ originalLanguage: 'ja' }, { originCountry: 'JP' }] },
      { originCountry: 'GB' },
    ]);
  });

  it('combines region with type and year', () => {
    const where = buildSeriesWhere({
      region: 'turkish',
      type: 'MINISERIES',
      year: 2020,
    });

    expect(where).toMatchObject({
      type: 'MINISERIES',
      firstAirYear: 2020,
    });
    expect(where.AND).toEqual([
      { OR: [{ originCountry: 'TR' }, { originalLanguage: 'tr' }] },
    ]);
  });
});

describe('buildSeriesOrderBy', () => {
  it('sorts by popularity by default', () => {
    expect(buildSeriesOrderBy()).toEqual([
      { voteCount: 'desc' },
      { worthScore: { sort: 'desc', nulls: 'last' } },
      { id: 'asc' },
    ]);
  });

  it('sorts by worth score, scoreless series last', () => {
    expect(buildSeriesOrderBy('rating')).toEqual([
      { worthScore: { sort: 'desc', nulls: 'last' } },
      { voteCount: 'desc' },
      { id: 'asc' },
    ]);
  });

  it('sorts by worth score ascending, scoreless series last', () => {
    expect(buildSeriesOrderBy('rating-asc')).toEqual([
      { worthScore: { sort: 'asc', nulls: 'last' } },
      { voteCount: 'desc' },
      { id: 'asc' },
    ]);
  });

  it('aboveRating is strict: exactly the threshold does not pass', () => {
    // Hero suggestion (> 7.5) and home Recently Ended rail (> 7):
    // a 7.5 / 7.0 series must not slip through an inclusive filter.
    expect(buildSeriesWhere({ aboveRating: 7.5 }).worthScore).toEqual({
      gt: 7.5,
    });
    expect(
      buildSeriesWhere({ minRating: 8, aboveRating: 7.5 }).worthScore,
    ).toEqual({ gte: 8, gt: 7.5 });
  });

  it('sorts newest by finale year first, oldest by first air year', () => {
    expect(buildSeriesOrderBy('newest')).toEqual([
      { lastAirYear: { sort: 'desc', nulls: 'last' } },
      { firstAirYear: { sort: 'desc', nulls: 'last' } },
      { tmdbId: 'desc' },
    ]);
    expect(buildSeriesOrderBy('oldest')).toEqual([
      { firstAirYear: { sort: 'asc', nulls: 'last' } },
      { tmdbId: 'asc' },
    ]);
  });
});
