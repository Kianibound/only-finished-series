/**
 * Quality journey — one spoiler-free sentence about how a series'
 * episode ratings move across seasons, computed from the IMDb
 * per-episode ratings already loaded for the detail-page chart.
 * Season numbers only, never episode titles or plot.
 *
 * Season average is the plain mean of that season's episode ratings,
 * rounded to 1 decimal. Deliberately NOT vote-weighted: a finale
 * with 50k votes would drown the rest of its season, and the journey
 * is about the typical episode, not the most-watched one. (The chart
 * shows raw episode ratings; this sentence summarizes their shape.)
 *
 * Honest thin data:
 * - A season with fewer than 3 rated episodes gets average = null
 *   (still listed with its rated-episode count) and never feeds the
 *   sentence: two episodes cannot speak for a season.
 * - The sentence needs at least 2 seasons with averages AND at least
 *   6 rated episodes overall; otherwise sentence = null and the UI
 *   shows only the numbers it actually has.
 * - No ratings at all returns null for the whole journey.
 *
 * Sentence rules, checked in this order against the rounded season
 * averages (the same numbers the UI shows):
 * 1. Steady: max - min <= 0.4
 *    -> "Steady quality across all N seasons." (N = seasons with an
 *    average, i.e. the seasons this sentence is actually about.)
 * 2. Weak ending: the final averaged season is the lowest by >= 0.7
 *    (every earlier average is at least 0.7 above it) and the earlier
 *    seasons average >= 7.0, so "strong" is earned
 *    -> "Strong run, weakest final season."
 * 3. Drop: from some season Y on, averages stay >= 0.7 below the
 *    earlier peak (peak >= 7.0 for "great" to be earned, and the
 *    final season is still down there, so a mid-run dip that
 *    recovers does not count)
 *    -> "Great through season X, drops from season Y."
 *    X is the last season before the drop, Y the first dropped one.
 * 4. Improves: from some season Y on, every average is >= 0.7 above
 *    the first season's average
 *    -> "Starts slower, gets stronger by season Y."
 * 5. Anything else -> "Season averages range from A to B."
 *    (A = lowest average, B = highest, 1 decimal.)
 */
export interface EpisodeRatingInput {
  seasonNumber: number;
  episodeNumber: number;
  rating: number;
  votes: number;
}

export interface QualityJourneySeason {
  season: number;
  average: number | null;
  ratedEpisodes: number;
}

export interface QualityJourney {
  sentence: string | null;
  seasons: QualityJourneySeason[];
  ratedEpisodes: number;
  totalEpisodes: number;
}

const MIN_RATED_EPISODES_PER_SEASON = 3;
const MIN_SEASONS_FOR_SENTENCE = 2;
const MIN_RATED_EPISODES_FOR_SENTENCE = 6;
const STEADY_RANGE = 0.4;
const BIG_MOVE = 0.7;
/** "Great"/"strong" wording is only used when the peak earns it. */
const STRONG_AVERAGE = 7.0;
/** Rounded 1-decimal averages still carry binary float dust. */
const EPSILON = 1e-9;

function round1(value: number): number {
  return Number(value.toFixed(1));
}

function buildSentence(averaged: QualityJourneySeason[]): string {
  const averages = averaged.map((season) => season.average as number);
  const min = Math.min(...averages);
  const max = Math.max(...averages);

  if (max - min <= STEADY_RANGE + EPSILON) {
    return `Steady quality across all ${averaged.length} seasons.`;
  }

  const finalAverage = averages[averages.length - 1] as number;
  const earlier = averages.slice(0, -1);
  const earlierMean =
    earlier.reduce((sum, average) => sum + average, 0) / earlier.length;

  if (
    earlierMean >= STRONG_AVERAGE - EPSILON &&
    Math.min(...earlier) - finalAverage >= BIG_MOVE - EPSILON
  ) {
    return 'Strong run, weakest final season.';
  }

  // Drop: first season that falls >= BIG_MOVE below the peak of the
  // seasons before it, with the tail (that season on) staying down
  // there on average and the final season still down.
  for (let index = 1; index < averages.length; index += 1) {
    const peak = Math.max(...averages.slice(0, index));
    const tail = averages.slice(index);
    const tailMean =
      tail.reduce((sum, average) => sum + average, 0) / tail.length;

    if (
      peak >= STRONG_AVERAGE - EPSILON &&
      peak - (averages[index] as number) >= BIG_MOVE - EPSILON &&
      peak - tailMean >= BIG_MOVE - EPSILON &&
      peak - finalAverage >= BIG_MOVE - EPSILON
    ) {
      const through = averaged[index - 1]?.season;
      const from = averaged[index]?.season;
      return `Great through season ${through}, drops from season ${from}.`;
    }
  }

  const firstAverage = averages[0] as number;

  // Improves: first season from which every remaining average holds
  // >= BIG_MOVE above the first season (a one-season spike that falls
  // back does not count).
  for (let index = 1; index < averages.length; index += 1) {
    const sustained = averages
      .slice(index)
      .every((average) => average - firstAverage >= BIG_MOVE - EPSILON);

    if (sustained) {
      return `Starts slower, gets stronger by season ${averaged[index]?.season}.`;
    }
  }

  return `Season averages range from ${min.toFixed(1)} to ${max.toFixed(1)}.`;
}

export function computeQualityJourney(
  episodeRatings: EpisodeRatingInput[],
  totalEpisodes: number,
): QualityJourney | null {
  if (episodeRatings.length === 0) {
    return null;
  }

  const bySeason = new Map<number, number[]>();

  for (const rating of episodeRatings) {
    const seasonRatings = bySeason.get(rating.seasonNumber) ?? [];
    seasonRatings.push(rating.rating);
    bySeason.set(rating.seasonNumber, seasonRatings);
  }

  const seasons: QualityJourneySeason[] = [...bySeason.entries()]
    .sort(([a], [b]) => a - b)
    .map(([season, ratings]) => ({
      season,
      average:
        ratings.length >= MIN_RATED_EPISODES_PER_SEASON
          ? round1(
              ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length,
            )
          : null,
      ratedEpisodes: ratings.length,
    }));

  const averaged = seasons.filter((season) => season.average !== null);
  const ratedEpisodes = episodeRatings.length;

  return {
    sentence:
      averaged.length >= MIN_SEASONS_FOR_SENTENCE &&
      ratedEpisodes >= MIN_RATED_EPISODES_FOR_SENTENCE
        ? buildSentence(averaged)
        : null,
    seasons,
    ratedEpisodes,
    totalEpisodes,
  };
}
