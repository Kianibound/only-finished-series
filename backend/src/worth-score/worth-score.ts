/**
 * Worth-watching score — the single documented place for the formula.
 *
 * Why this exists: the old community average was hidden below 10 site
 * votes, so almost every series effectively had no score. The worth
 * score starts from external data (IMDb + TMDB) the day a series is
 * imported, and site votes blend in gradually as they arrive. There is
 * deliberately NO ending verdict derived from these numbers.
 *
 * External score (per source, Bayesian weighted rating):
 *   WR = (v / (v + m)) * R + (m / (v + m)) * C
 *   R = source average rating (0-10), v = source vote count,
 *   m = prior weight for that source (see below),
 *   C = prior mean every source shrinks toward when votes are few.
 * A 9.8 average from 12 votes therefore lands near C, not at the top:
 * few votes cannot outrank a proven series.
 *
 * Combining sources: each source contributes with an "effective votes"
 * weight e = v * m / (v + m). e grows with real votes but saturates at
 * m, so IMDb's much larger vote counts cannot completely drown TMDB,
 * while IMDb (m = 1000) still outweighs TMDB (m = 250) up to ~4:1 when
 * both are proven. external = sum(e_i * WR_i) / sum(e_i). With only one
 * source present, external is simply that source's WR.
 *
 * Site votes: final = (external * W + userSum) / (W + userCount) with
 * W = 25, i.e. 25 site votes carry the same weight as all external
 * data combined, 75 site votes carry 75%. With no external data at
 * all, external is replaced by the prior mean C with a weak weight of
 * 5, so a handful of site votes still cannot produce a fake 10.0.
 * With no external data and no site votes the score is null — the UI
 * shows "No rating data yet", never an invented number.
 *
 * Constants:
 *   C = 7.0   prior mean (typical finished-series average sits ~7).
 *   m IMDb = 1000, m TMDB = 250 (TMDB vote counts run far smaller).
 *   W = 25 site votes to reach 50% weight against external data.
 *   Prior-only weight = 5 when there is no external data.
 *
 * OMDb (Rotten Tomatoes / Metacritic) is intentionally NOT a source:
 * its ~900/day budget is reserved for importer tie-breaking, and
 * ~1,400 series could not even be covered once within one day, let
 * alone refreshed. IMDb + TMDB need no per-series quota (local IMDb
 * dataset files + vote counts already stored from TMDB).
 */
export const WORTH_SCORE_PRIOR_MEAN = 7.0;
export const WORTH_SCORE_IMDB_PRIOR_WEIGHT = 1000;
export const WORTH_SCORE_TMDB_PRIOR_WEIGHT = 250;
export const WORTH_SCORE_SITE_VOTE_WEIGHT = 25;
export const WORTH_SCORE_PRIOR_ONLY_WEIGHT = 5;

export type WorthScoreSource = 'imdb' | 'tmdb';

export interface RatingSourceInput {
  rating: number | null | undefined;
  votes: number | null | undefined;
}

export interface WorthScoreInput {
  imdb?: RatingSourceInput | null;
  tmdb?: RatingSourceInput | null;
  /** Site (SeriesVerdict) votes: average and count, if any. */
  userAverage?: number | null;
  userCount?: number;
}

export interface WorthScoreResult {
  /** IMDb+TMDB only; null when neither source has usable data. */
  externalScore: number | null;
  /** External blended with site votes; null when there is no data. */
  score: number | null;
  /** External sources that actually contributed. */
  sources: WorthScoreSource[];
}

interface SourceContribution {
  source: WorthScoreSource;
  weightedRating: number;
  effectiveVotes: number;
}

function sourceContribution(
  source: WorthScoreSource,
  input: RatingSourceInput | null | undefined,
  priorWeight: number,
): SourceContribution | null {
  const rating = input?.rating;
  const votes = input?.votes;

  if (
    rating === null ||
    rating === undefined ||
    votes === null ||
    votes === undefined ||
    !Number.isFinite(rating) ||
    !Number.isFinite(votes) ||
    rating <= 0 ||
    rating > 10 ||
    votes <= 0
  ) {
    return null;
  }

  const weightedRating =
    (votes / (votes + priorWeight)) * rating +
    (priorWeight / (votes + priorWeight)) * WORTH_SCORE_PRIOR_MEAN;
  const effectiveVotes = (votes * priorWeight) / (votes + priorWeight);

  return { source, weightedRating, effectiveVotes };
}

export function computeExternalScore(input: {
  imdb?: RatingSourceInput | null;
  tmdb?: RatingSourceInput | null;
}): { externalScore: number | null; sources: WorthScoreSource[] } {
  const contributions = [
    sourceContribution('imdb', input.imdb, WORTH_SCORE_IMDB_PRIOR_WEIGHT),
    sourceContribution('tmdb', input.tmdb, WORTH_SCORE_TMDB_PRIOR_WEIGHT),
  ].filter((item): item is SourceContribution => item !== null);

  if (contributions.length === 0) {
    return { externalScore: null, sources: [] };
  }

  const totalWeight = contributions.reduce(
    (sum, item) => sum + item.effectiveVotes,
    0,
  );
  const externalScore =
    contributions.reduce(
      (sum, item) => sum + item.effectiveVotes * item.weightedRating,
      0,
    ) / totalWeight;

  return {
    externalScore,
    sources: contributions.map((item) => item.source),
  };
}

export function blendSiteVotes(
  externalScore: number | null,
  userAverage: number | null | undefined,
  userCount: number | undefined,
): number | null {
  const count =
    userCount !== undefined && Number.isFinite(userCount) && userCount > 0
      ? Math.floor(userCount)
      : 0;

  if (count === 0 || userAverage === null || userAverage === undefined) {
    return externalScore;
  }

  if (!Number.isFinite(userAverage)) {
    return externalScore;
  }

  const userSum = userAverage * count;

  if (externalScore === null) {
    return (
      (WORTH_SCORE_PRIOR_MEAN * WORTH_SCORE_PRIOR_ONLY_WEIGHT + userSum) /
      (WORTH_SCORE_PRIOR_ONLY_WEIGHT + count)
    );
  }

  return (
    (externalScore * WORTH_SCORE_SITE_VOTE_WEIGHT + userSum) /
    (WORTH_SCORE_SITE_VOTE_WEIGHT + count)
  );
}

export function computeWorthScore(input: WorthScoreInput): WorthScoreResult {
  const { externalScore, sources } = computeExternalScore(input);
  const score = blendSiteVotes(
    externalScore,
    input.userAverage,
    input.userCount,
  );

  return { externalScore, score, sources };
}

/**
 * Minimal Prisma surface the recompute helper needs, so verdicts,
 * watched, the importer and the backfill script can all share it
 * without a Nest module of its own.
 */
export interface WorthScorePrisma {
  series: {
    findUnique(args: {
      where: { id: number };
      select: {
        imdbRating: true;
        imdbVotes: true;
        voteAverage: true;
        voteCount: true;
      };
    }): Promise<{
      imdbRating: number | null;
      imdbVotes: number | null;
      voteAverage: number;
      voteCount: number;
    } | null>;
    update(args: {
      where: { id: number };
      data: { externalScore: number | null; worthScore: number | null };
    }): Promise<unknown>;
  };
  seriesVerdict: {
    aggregate(args: {
      where: { seriesId: number };
      _avg: { score: true };
      _count: { _all: true };
    }): Promise<{
      _avg: { score: number | null };
      _count: { _all: number };
    }>;
  };
}

/**
 * Recompute and store externalScore + worthScore for one series from
 * its stored IMDb/TMDB numbers and current site votes. Call after any
 * change to those inputs (verdict save/delete, unwatch deleting a
 * verdict, import, backfill). Returns the result, or null when the
 * series no longer exists.
 */
export async function recomputeSeriesWorthScore(
  prisma: WorthScorePrisma,
  seriesId: number,
): Promise<WorthScoreResult | null> {
  const series = await prisma.series.findUnique({
    where: { id: seriesId },
    select: {
      imdbRating: true,
      imdbVotes: true,
      voteAverage: true,
      voteCount: true,
    },
  });

  if (!series) {
    return null;
  }

  const verdicts = await prisma.seriesVerdict.aggregate({
    where: { seriesId },
    _avg: { score: true },
    _count: { _all: true },
  });

  const result = computeWorthScore({
    imdb: { rating: series.imdbRating, votes: series.imdbVotes },
    tmdb: { rating: series.voteAverage, votes: series.voteCount },
    userAverage: verdicts._avg.score,
    userCount: verdicts._count._all,
  });

  await prisma.series.update({
    where: { id: seriesId },
    data: {
      externalScore: result.externalScore,
      worthScore: result.score,
    },
  });

  return result;
}
