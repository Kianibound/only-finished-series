import type { Prisma } from '../generated/prisma/client';
import type { SeriesSort } from './dto/list-series-query.dto';
import type { SeriesListQuery } from './series.types';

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

  if (query.type) {
    where.type = query.type;
  }

  if (query.year !== undefined) {
    where.firstAirYear = query.year;
  }

  if (query.minRating !== undefined) {
    where.voteAverage = { gte: query.minRating };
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

      where.AND = genreFilters;
    }
  }

  if (query.network && query.network.length > 0) {
    where.networks = {
      some: {
        slug: { in: query.network },
      },
    };
  }

  return where;
}

export function buildSeriesOrderBy(
  sort: SeriesSort = 'popular',
): Prisma.SeriesOrderByWithRelationInput[] {
  switch (sort) {
    case 'rating':
      return [{ voteAverage: 'desc' }, { voteCount: 'desc' }, { id: 'asc' }];
    case 'rating-asc':
      return [{ voteAverage: 'asc' }, { voteCount: 'desc' }, { id: 'asc' }];
    case 'newest':
      return [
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
      return [{ voteCount: 'desc' }, { voteAverage: 'desc' }, { id: 'asc' }];
  }
}
