import { describe, expect, it } from 'vitest';
import {
  clampGoodRatedLimit,
  GOOD_RATED_DEFAULT_LIMIT,
  GOOD_RATED_MAX_LIMIT,
  selectGoodRatedCandidates,
} from './good-rated-import';
import type { TmdbDiscoverItem } from './tmdb.types';

function makeItem(
  id: number,
  voteAverage: number,
  voteCount: number,
): TmdbDiscoverItem {
  return {
    id,
    name: `Show ${id}`,
    original_name: `Show ${id}`,
    overview: '',
    first_air_date: '2010-01-01',
    last_air_date: '2014-01-01',
    vote_average: voteAverage,
    vote_count: voteCount,
    poster_path: null,
    backdrop_path: null,
  };
}

describe('selectGoodRatedCandidates', () => {
  it('keeps only series at/above rating 7 and 100 votes', () => {
    const candidates = selectGoodRatedCandidates(
      [
        makeItem(1, 8.4, 900), // The Killing class: good, well voted
        makeItem(2, 7.0, 100), // exactly on both bars: kept
        makeItem(3, 6.9, 5000), // popular but below the rating bar
        makeItem(4, 9.1, 99), // loved by too few to trust
        makeItem(5, 7.8, 250), // niche/foreign good show under old 500 floor
      ],
      new Set(),
    );

    expect(candidates.map((item) => item.id)).toEqual([1, 5, 2]);
  });

  it('skips known ids and dedupes the merged Ended+Canceled lists', () => {
    const candidates = selectGoodRatedCandidates(
      [makeItem(1, 8.0, 500), makeItem(2, 8.0, 400), makeItem(2, 8.0, 400)],
      new Set([1]),
    );

    expect(candidates.map((item) => item.id)).toEqual([2]);
  });

  it('orders most-voted first, rating breaking ties', () => {
    const candidates = selectGoodRatedCandidates(
      [makeItem(1, 9.5, 120), makeItem(2, 7.2, 8000), makeItem(3, 8.0, 8000)],
      new Set(),
    );

    expect(candidates.map((item) => item.id)).toEqual([3, 2, 1]);
  });
});

describe('clampGoodRatedLimit', () => {
  it('defaults and clamps into the bounded per-run range', () => {
    expect(clampGoodRatedLimit()).toBe(GOOD_RATED_DEFAULT_LIMIT);
    expect(clampGoodRatedLimit(0)).toBe(GOOD_RATED_DEFAULT_LIMIT);
    expect(clampGoodRatedLimit(-5)).toBe(GOOD_RATED_DEFAULT_LIMIT);
    expect(clampGoodRatedLimit(50)).toBe(50);
    expect(clampGoodRatedLimit(99_999)).toBe(GOOD_RATED_MAX_LIMIT);
  });
});
