import type { TmdbDiscoverItem } from './tmdb.types';

/**
 * "Good finished series" sweep thresholds (import:good).
 *
 * Why these numbers: the old rating pass (import:rated) only took the
 * top 1000 Ended series sorted by vote_average with a 500-vote floor,
 * so a well-known 7.x–8.x show could rank below the cut, a Canceled
 * show was never in that pass at all, and a niche/foreign good show
 * under 500 TMDB votes was excluded outright. This sweep is a
 * threshold sweep instead of a top-N list: every Ended AND Canceled
 * series at/above the rating bar enters the candidate pool.
 *
 * - Rating >= 7.0: the "good series" bar. Below 7 the catalogue fills
 *   with filler; at 7+ a finished show is at least worth listing.
 * - Votes >= 100: a real audience has rated it. The old 500 floor
 *   misses exactly the class this sweep exists for (foreign/niche
 *   good shows, e.g. non-English originals, often sit at a few
 *   hundred TMDB votes), while a floor near zero would let a handful
 *   of fans push obscure junk over 7.0. 100 keeps the pool sane and
 *   bounds TVmaze/OMDb verification load; the 2-of-3 verification and
 *   the Scripted/Miniseries mapper filter still apply after this.
 */
export const GOOD_RATED_MIN_VOTE_AVERAGE = 7;
export const GOOD_RATED_MIN_VOTE_COUNT = 100;

/** Default per-run candidate cap (matches the admin Import modal). */
export const GOOD_RATED_DEFAULT_LIMIT = 300;
/** Hard per-run cap; the remainder is checkpointed, never dropped. */
export const GOOD_RATED_MAX_LIMIT = 1000;

/** Clamp a user-supplied per-run limit into [1, GOOD_RATED_MAX_LIMIT]. */
export function clampGoodRatedLimit(limit?: number): number {
  if (!limit || !Number.isFinite(limit) || limit <= 0) {
    return GOOD_RATED_DEFAULT_LIMIT;
  }

  return Math.min(Math.floor(limit), GOOD_RATED_MAX_LIMIT);
}

/**
 * Candidate selection for the good-rated sweep, pure for testability:
 * keep only items at/above both thresholds (re-checked here even
 * though TMDB discover was asked to filter, so a stray below-bar item
 * can never slip in), drop ids already in the DB (known-skip: no
 * detail fetch or verification quota is spent on them), dedupe by id
 * (the Ended and Canceled discovers are merged by the caller), and
 * order most-voted first — so when the per-run cap defers the tail,
 * the famous series people actually look for are checked first and
 * the long tail waits in the checkpoint.
 */
export function selectGoodRatedCandidates(
  items: TmdbDiscoverItem[],
  knownIds: ReadonlySet<number>,
): TmdbDiscoverItem[] {
  const byId = new Map<number, TmdbDiscoverItem>();

  for (const item of items) {
    if (byId.has(item.id) || knownIds.has(item.id)) {
      continue;
    }

    if (
      !Number.isFinite(item.vote_average) ||
      item.vote_average < GOOD_RATED_MIN_VOTE_AVERAGE ||
      !Number.isFinite(item.vote_count) ||
      item.vote_count < GOOD_RATED_MIN_VOTE_COUNT
    ) {
      continue;
    }

    byId.set(item.id, item);
  }

  return [...byId.values()].sort(
    (a, b) =>
      b.vote_count - a.vote_count ||
      b.vote_average - a.vote_average ||
      a.id - b.id,
  );
}
