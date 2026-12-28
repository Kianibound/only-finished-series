import type { Prisma, SeriesType } from '../generated/prisma/client';
import type { TopRankedSeriesItem } from './series.types';

/**
 * Top 100 ranking rules.
 *
 * Order: worthScore desc (the IMDb+TMDB Bayesian blend with site votes
 * blended in — see src/worth-score), then IMDb votes desc, TMDB votes
 * desc, title asc, id asc. The tie-break chain makes ranks fully
 * deterministic: equal scores never shuffle between requests.
 *
 * Eligibility: finished (ENDED/CANCELED), not hidden, worthScore not
 * null, and at least one external source with a meaningful sample —
 * TMDB >= 100 votes OR IMDb >= 1,000 votes. The Bayesian shrinkage
 * already pulls few-vote averages toward the prior mean, but a Top 100
 * list should not feature a series almost nobody has rated at all.
 * The either-source rule works before the IMDb backfill (TMDB votes
 * alone qualify a series) and after it (IMDb's larger counts qualify
 * series TMDB barely knows), and the thresholds sit at the sources'
 * prior weights' order of magnitude (m TMDB = 250, m IMDb = 1000), so
 * every listed series has real evidence behind its score.
 */
export const TOP_100_LIMIT = 100;
export const TOP_100_MIN_TMDB_VOTES = 100;
export const TOP_100_MIN_IMDB_VOTES = 1000;

export function buildTop100Where(type: SeriesType): Prisma.SeriesWhereInput {
  return {
    type,
    status: { in: ['ENDED', 'CANCELED'] },
    hidden: false,
    worthScore: { not: null },
    OR: [
      { voteCount: { gte: TOP_100_MIN_TMDB_VOTES } },
      { imdbVotes: { gte: TOP_100_MIN_IMDB_VOTES } },
    ],
  };
}

export const TOP_100_ORDER_BY: Prisma.SeriesOrderByWithRelationInput[] = [
  { worthScore: { sort: 'desc', nulls: 'last' } },
  { imdbVotes: { sort: 'desc', nulls: 'last' } },
  { voteCount: 'desc' },
  { title: 'asc' },
  { id: 'asc' },
];

export const TOP_100_SELECT = {
  tmdbId: true,
  title: true,
  originalTitle: true,
  type: true,
  firstAirYear: true,
  lastAirYear: true,
  seasonCount: true,
  episodeCount: true,
  worthScore: true,
  voteAverage: true,
  voteCount: true,
  imdbRating: true,
  imdbVotes: true,
  posterPath: true,
  backdropPath: true,
  genres: {
    select: {
      name: true,
      slug: true,
    },
    orderBy: {
      name: 'asc',
    },
  },
  _count: {
    select: {
      verdicts: true,
    },
  },
} satisfies Prisma.SeriesSelect;

export interface Top100Row {
  tmdbId: number;
  title: string;
  originalTitle: string;
  type: SeriesType;
  firstAirYear: number | null;
  lastAirYear: number | null;
  seasonCount: number;
  episodeCount: number;
  worthScore: number | null;
  voteAverage: number;
  voteCount: number;
  imdbRating: number | null;
  imdbVotes: number | null;
  posterPath: string | null;
  backdropPath: string | null;
  genres: Array<{ name: string; slug: string }>;
  _count: { verdicts: number };
}

/**
 * Map ordered rows to ranked items. Rows without a worthScore are
 * dropped defensively (the query already excludes them) so a rank is
 * never assigned to a scoreless series.
 */
export function mapTop100Rows(rows: Top100Row[]): TopRankedSeriesItem[] {
  return rows
    .filter(
      (row): row is Top100Row & { worthScore: number } =>
        row.worthScore !== null,
    )
    .map((row, index) => {
      const sources: Array<'imdb' | 'tmdb'> = [];

      if (
        row.imdbRating !== null &&
        row.imdbRating > 0 &&
        row.imdbVotes !== null &&
        row.imdbVotes > 0
      ) {
        sources.push('imdb');
      }

      if (row.voteAverage > 0 && row.voteCount > 0) {
        sources.push('tmdb');
      }

      return {
        rank: index + 1,
        tmdbId: row.tmdbId,
        title: row.title,
        originalTitle: row.originalTitle,
        type: row.type,
        firstAirYear: row.firstAirYear,
        lastAirYear: row.lastAirYear,
        seasonCount: row.seasonCount,
        episodeCount: row.episodeCount,
        worthScore: row.worthScore,
        sources,
        siteScoreCount: row._count.verdicts,
        combinedVotes: row.voteCount + (row.imdbVotes ?? 0),
        posterPath: row.posterPath,
        backdropPath: row.backdropPath,
        genres: row.genres,
      };
    });
}
