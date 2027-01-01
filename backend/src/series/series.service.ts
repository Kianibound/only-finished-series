import { Injectable, NotFoundException } from '@nestjs/common';
import type { CreditRole, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { loadEndingVoteSummary } from '../ending-votes/ending-votes';
import type { ListSeriesQueryDto } from './dto/list-series-query.dto';
import type { PlanSeriesQueryDto } from './dto/plan-series-query.dto';
import type { RandomSeriesQueryDto } from './dto/random-series-query.dto';
import { computeQualityJourney } from './quality-journey';
import { buildSeriesOrderBy, buildSeriesWhere } from './series.query';
import type {
  GenreListItem,
  NetworkListItem,
  PaginatedSeriesResponse,
  PlanSeriesResponse,
  RandomSeriesResponse,
  SeriesDetail,
  SeriesListItem,
  Top100Response,
} from './series.types';
import {
  maxEpisodeCount,
  PLAN_BUDGETS,
  PLAN_CANDIDATE_LIMIT,
  planRuntime,
  planSchedule,
  rankPlanCandidates,
} from './time-planner';
import {
  buildTop100Where,
  mapTop100Rows,
  TOP_100_LIMIT,
  TOP_100_MIN_IMDB_VOTES,
  TOP_100_MIN_TMDB_VOTES,
  TOP_100_ORDER_BY,
  TOP_100_SELECT,
} from './top-100';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const SIMILAR_LIMIT = 10;

const SERIES_LIST_SELECT = {
  id: true,
  tmdbId: true,
  title: true,
  originalTitle: true,
  persianTitle: true,
  overview: true,
  overviewFa: true,
  type: true,
  status: true,
  firstAirYear: true,
  lastAirYear: true,
  seasonCount: true,
  episodeCount: true,
  voteAverage: true,
  voteCount: true,
  worthScore: true,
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
} satisfies Prisma.SeriesSelect;

const SERIES_RANDOM_SELECT = {
  tmdbId: true,
  title: true,
  originalTitle: true,
  persianTitle: true,
  overview: true,
  overviewFa: true,
  type: true,
  status: true,
  firstAirYear: true,
  lastAirYear: true,
  seasonCount: true,
  episodeCount: true,
  voteAverage: true,
  voteCount: true,
  worthScore: true,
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
} satisfies Prisma.SeriesSelect;

const SERIES_DETAIL_SELECT = {
  // Internal id keys the ending-vote groupBy; stripped from the
  // response in findByTmdbId, never exposed.
  id: true,
  tmdbId: true,
  title: true,
  originalTitle: true,
  persianTitle: true,
  overview: true,
  overviewFa: true,
  type: true,
  status: true,
  firstAirYear: true,
  lastAirYear: true,
  seasonCount: true,
  episodeCount: true,
  voteAverage: true,
  voteCount: true,
  worthScore: true,
  originCountry: true,
  originalLanguage: true,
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
  networks: {
    select: {
      name: true,
      slug: true,
      logoPath: true,
    },
    orderBy: {
      name: 'asc',
    },
  },
  seasons: {
    select: {
      seasonNumber: true,
      episodeCount: true,
      airDate: true,
      posterPath: true,
    },
    orderBy: {
      seasonNumber: 'asc',
    },
  },
  credits: {
    select: {
      name: true,
      character: true,
      role: true,
      profilePath: true,
      order: true,
    },
    orderBy: {
      id: 'asc',
    },
  },
  episodeRatings: {
    select: {
      seasonNumber: true,
      episodeNumber: true,
      rating: true,
      votes: true,
    },
    orderBy: [{ seasonNumber: 'asc' }, { episodeNumber: 'asc' }],
  },
  trailerSite: true,
  trailerKey: true,
  hidden: true,
} satisfies Prisma.SeriesSelect;

const CREDIT_ROLE_ORDER: Record<CreditRole, number> = {
  CAST: 0,
  DIRECTOR: 1,
  WRITER: 2,
  CREATOR: 3,
};

function sortCredits<
  T extends { role: CreditRole; order: number | null; name: string },
>(credits: T[]): T[] {
  return [...credits].sort((a, b) => {
    const roleDifference =
      CREDIT_ROLE_ORDER[a.role] - CREDIT_ROLE_ORDER[b.role];

    if (roleDifference !== 0) {
      return roleDifference;
    }

    if (a.role === 'CAST') {
      const aOrder = a.order ?? Number.MAX_SAFE_INTEGER;
      const bOrder = b.order ?? Number.MAX_SAFE_INTEGER;
      return aOrder - bOrder;
    }

    return a.name.localeCompare(b.name);
  });
}
@Injectable()
export class SeriesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListSeriesQueryDto): Promise<PaginatedSeriesResponse> {
    const page = query.page ?? DEFAULT_PAGE;
    const limit = Math.min(query.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
    const where = buildSeriesWhere(query);
    const orderBy = buildSeriesOrderBy(query.sort);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.series.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        select: SERIES_LIST_SELECT,
      }),
      this.prisma.series.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findRandom(query: RandomSeriesQueryDto): Promise<RandomSeriesResponse> {
    const where = buildSeriesWhere({
      genre: query.genre ? [query.genre] : undefined,
      type: query.type,
      minRating: query.minRating,
      aboveRating: query.aboveRating,
    });

    const total = await this.prisma.series.count({ where });

    if (total === 0) {
      throw new NotFoundException('No series match these filters');
    }

    const skip = Math.floor(Math.random() * total);
    const series = await this.prisma.series.findFirst({
      where,
      orderBy: { id: 'asc' },
      skip,
      take: 1,
      select: SERIES_RANDOM_SELECT,
    });

    if (!series) {
      throw new NotFoundException('No series match these filters');
    }

    return series;
  }

  async findByTmdbId(tmdbId: number): Promise<SeriesDetail> {
    const series = await this.prisma.series.findUnique({
      where: { tmdbId },
      select: SERIES_DETAIL_SELECT,
    });

    if (!series || series.hidden) {
      throw new NotFoundException('Series not found');
    }

    const { id, trailerSite, trailerKey, hidden, ...detail } = series;
    void hidden;

    // Both summaries are computed fresh per request here:
    // qualityJourney from the episodeRatings already loaded above,
    // endingVotes from one indexed groupBy. NOTE: the frontend
    // caches this whole payload for hours ('use cache' in
    // series-detail-data.ts), so the ending-vote count in it can be
    // stale on the page — the strip therefore refetches the summary
    // endpoint on mount and after every save instead of trusting
    // this copy (the 2027-01-01 "vote saved but nobody voted" bug).
    return {
      ...detail,
      credits: sortCredits(series.credits),
      trailer:
        trailerSite && trailerKey
          ? { site: trailerSite, key: trailerKey }
          : null,
      qualityJourney: computeQualityJourney(
        series.episodeRatings,
        series.episodeCount,
      ),
      endingVotes: await loadEndingVoteSummary(this.prisma, id),
    };
  }

  /**
   * Time planner (see time-planner.ts for budgets/ranking). Guests
   * get the full catalogue; a logged-in caller's watched series are
   * excluded. Watchlist items stay eligible on purpose.
   */
  async plan(
    userId: number | null,
    query: PlanSeriesQueryDto,
    today: Date = new Date(),
  ): Promise<PlanSeriesResponse> {
    const budget = PLAN_BUDGETS[query.window];

    const candidates = await this.prisma.series.findMany({
      where: {
        hidden: false,
        worthScore: { not: null },
        episodeCount: {
          gte: 2,
          lte: maxEpisodeCount(budget.episodeBudget),
        },
        ...(query.genre ? { genres: { some: { slug: query.genre } } } : {}),
        ...(query.exclude && query.exclude.length > 0
          ? { tmdbId: { notIn: query.exclude } }
          : {}),
        ...(userId !== null ? { watchedBy: { none: { userId } } } : {}),
      },
      orderBy: [{ worthScore: 'desc' }, { id: 'asc' }],
      take: PLAN_CANDIDATE_LIMIT,
      select: { ...SERIES_LIST_SELECT, episodeRuntime: true },
    });

    const ranked = rankPlanCandidates(
      candidates.map((candidate) => ({
        ...candidate,
        // Query guarantees worthScore is not null; narrow for ranking.
        worthScore: candidate.worthScore as number,
      })),
      budget.episodeBudget,
    );

    return {
      window: query.window,
      days: budget.days,
      episodesPerDay: budget.episodesPerDay,
      episodeBudget: budget.episodeBudget,
      items: ranked.map((candidate) => {
        const { episodeRuntime, ...item } = candidate;
        return {
          ...item,
          ...planRuntime(candidate.episodeCount, episodeRuntime),
          ...planSchedule(candidate.episodeCount, budget.episodesPerDay, today),
        };
      }),
    };
  }

  async findSimilarByTmdbId(tmdbId: number): Promise<SeriesListItem[]> {
    const series = await this.prisma.series.findUnique({
      where: { tmdbId },
      select: {
        id: true,
        hidden: true,
        genres: {
          select: {
            id: true,
          },
        },
      },
    });

    if (!series || series.hidden) {
      throw new NotFoundException('Series not found');
    }

    const genreIds = series.genres.map((genre) => genre.id);

    if (genreIds.length === 0) {
      return [];
    }

    const genreIdSet = new Set(genreIds);
    const candidates = await this.prisma.series.findMany({
      where: {
        id: { not: series.id },
        hidden: false,
        genres: {
          some: {
            id: { in: genreIds },
          },
        },
      },
      select: {
        ...SERIES_LIST_SELECT,
        genres: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
          orderBy: {
            name: 'asc',
          },
        },
      },
    });

    return candidates
      .map((candidate) => ({
        candidate,
        overlap: candidate.genres.filter((genre) => genreIdSet.has(genre.id))
          .length,
      }))
      .sort(
        (a, b) =>
          b.overlap - a.overlap ||
          (b.candidate.worthScore ?? -1) - (a.candidate.worthScore ?? -1) ||
          b.candidate.voteCount - a.candidate.voteCount,
      )
      .slice(0, SIMILAR_LIMIT)
      .map(({ candidate }) => {
        const { genres, ...item } = candidate;

        return {
          ...item,
          genres: genres.map(({ name, slug }) => ({ name, slug })),
        };
      });
  }

  /**
   * Both Top 100 lists in one response (one indexed query per tab).
   * Ranking/eligibility rules live in ./top-100.
   */
  async top100(): Promise<Top100Response> {
    const [series, miniseries] = await Promise.all([
      this.prisma.series.findMany({
        where: buildTop100Where('SERIES'),
        orderBy: TOP_100_ORDER_BY,
        take: TOP_100_LIMIT,
        select: TOP_100_SELECT,
      }),
      this.prisma.series.findMany({
        where: buildTop100Where('MINISERIES'),
        orderBy: TOP_100_ORDER_BY,
        take: TOP_100_LIMIT,
        select: TOP_100_SELECT,
      }),
    ]);

    return {
      limit: TOP_100_LIMIT,
      minTmdbVotes: TOP_100_MIN_TMDB_VOTES,
      minImdbVotes: TOP_100_MIN_IMDB_VOTES,
      series: mapTop100Rows(series),
      miniseries: mapTop100Rows(miniseries),
    };
  }

  async listGenres(): Promise<GenreListItem[]> {
    return this.prisma.genre.findMany({
      where: {
        series: {
          some: {
            status: { in: ['ENDED', 'CANCELED'] },
            hidden: false,
          },
        },
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
      },
    });
  }

  async listNetworks(): Promise<NetworkListItem[]> {
    return this.prisma.network.findMany({
      where: {
        series: {
          some: {
            status: { in: ['ENDED', 'CANCELED'] },
            hidden: false,
          },
        },
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        logoPath: true,
      },
    });
  }
}
