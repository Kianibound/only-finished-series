import type { Prisma } from '../generated/prisma/client';
import type { SeriesRegion, SeriesSort } from './dto/list-series-query.dto';
import type { SeriesListQuery } from './series.types';

// European region: origin countries in continental Europe. GB is excluded
// on purpose — British series have their own section.
const EUROPEAN_COUNTRIES = [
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
];

/**
 * Region mapping. British is country-only (English is shared with the US),
 * Korean/Turkish accept country or language, and Japanese is live-action
 * only: Japanese animation stays in the separate anime section.
 */
const REGION_WHERE: Record<SeriesRegion, Prisma.SeriesWhereInput> = {
  british: { originCountry: 'GB' },
  european: { originCountry: { in: EUROPEAN_COUNTRIES } },
  korean: { OR: [{ originCountry: 'KR' }, { originalLanguage: 'ko' }] },
  japanese: {
    AND: [
      { OR: [{ originCountry: 'JP' }, { originalLanguage: 'ja' }] },
      { genres: { none: { slug: 'animation' } } },
    ],
  },
  turkish: { OR: [{ originCountry: 'TR' }, { originalLanguage: 'tr' }] },
};

export function buildSeriesWhere(
  query: SeriesListQuery,
): Prisma.SeriesWhereInput {
  const where: Prisma.SeriesWhereInput = {
    status: { in: ['ENDED', 'CANCELED'] },
    hidden: false,
  };

  const q = query.q?.trim();

  if (q) {
    where.OR = [
      { title: { contains: q, mode: 'insensitive' } },
      { originalTitle: { contains: q, mode: 'insensitive' } },
      { persianTitle: { contains: q, mode: 'insensitive' } },
    ];
  }

  // AND conditions are collected in one array and assigned once at the
  // end, so the genre branch and the region branch can never clobber each
  // other: region AND genre always both apply.
  const andFilters: Prisma.SeriesWhereInput[] = [];

  if (query.type) {
    where.type = query.type;
  }

  if (query.year !== undefined) {
    where.firstAirYear = query.year;
  }

  if (query.minRating !== undefined || query.aboveRating !== undefined) {
    // Rating filter = worth-watching score (the number cards show),
    // not the raw TMDB average. Null scores never pass. minRating is
    // inclusive (>=, the filter chips); aboveRating is strict (>, the
    // hero suggestion floor and the home Recently Ended rail), so a
    // series scoring exactly the threshold never slips through.
    where.worthScore = {
      ...(query.minRating !== undefined ? { gte: query.minRating } : {}),
      ...(query.aboveRating !== undefined ? { gt: query.aboveRating } : {}),
    };
  }

  if (query.minVotes !== undefined || query.maxVotes !== undefined) {
    where.voteCount = {
      ...(query.minVotes !== undefined ? { gte: query.minVotes } : {}),
      ...(query.maxVotes !== undefined ? { lte: query.maxVotes } : {}),
    };
  }

  if (query.genre && query.genre.length > 0) {
    const hasAnime = query.genre.includes('anime');
    const hasAnimation = query.genre.includes('animation');

    if (!hasAnime && !hasAnimation) {
      where.genres = {
        some: {
          slug: { in: query.genre },
        },
      };
    } else {
      const otherGenres = query.genre.filter(
        (slug) => slug !== 'anime' && slug !== 'animation',
      );
      const genreFilters: Prisma.SeriesWhereInput[] = [];

      if (otherGenres.length > 0) {
        genreFilters.push({
          genres: { some: { slug: { in: otherGenres } } },
        });
      }

      if (hasAnime) {
        genreFilters.push({ genres: { some: { slug: 'animation' } } });
        genreFilters.push({
          OR: [{ originalLanguage: 'ja' }, { originCountry: 'JP' }],
        });
      } else {
        genreFilters.push({ genres: { some: { slug: 'animation' } } });
        genreFilters.push({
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
        });
      }

      andFilters.push(...genreFilters);
    }
  }

  if (query.region) {
    andFilters.push(REGION_WHERE[query.region]);
  }

  if (query.network && query.network.length > 0) {
    where.networks = {
      some: {
        slug: { in: query.network },
      },
    };
  }

  if (andFilters.length > 0) {
    where.AND = andFilters;
  }

  return where;
}

export function buildSeriesOrderBy(
  sort: SeriesSort = 'popular',
): Prisma.SeriesOrderByWithRelationInput[] {
  switch (sort) {
    case 'rating':
      return [
        { worthScore: { sort: 'desc', nulls: 'last' } },
        { voteCount: 'desc' },
        { id: 'asc' },
      ];
    case 'rating-asc':
      return [
        { worthScore: { sort: 'asc', nulls: 'last' } },
        { voteCount: 'desc' },
        { id: 'asc' },
      ];
    case 'newest':
      // Recently *ended* first: this is a finished-series catalogue,
      // so the finale year leads; first-air year only breaks ties
      // (a long run that ended this year beats a new short one).
      return [
        { lastAirYear: { sort: 'desc', nulls: 'last' } },
        { firstAirYear: { sort: 'desc', nulls: 'last' } },
        { tmdbId: 'desc' },
      ];
    case 'oldest':
      return [
        { firstAirYear: { sort: 'asc', nulls: 'last' } },
        { tmdbId: 'asc' },
      ];
    case 'popular':
    default:
      return [
        { voteCount: 'desc' },
        { worthScore: { sort: 'desc', nulls: 'last' } },
        { id: 'asc' },
      ];
  }
}
