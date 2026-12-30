import { describe, expect, it } from 'vitest';
import {
  computeQualityJourney,
  type EpisodeRatingInput,
} from './quality-journey';

/** Builds rated episodes with a flat rating per season. */
function seasonRatings(
  seasons: Array<{ season: number; rating: number; episodes?: number }>,
): EpisodeRatingInput[] {
  return seasons.flatMap(({ season, rating, episodes = 4 }) =>
    Array.from({ length: episodes }, (_, index) => ({
      seasonNumber: season,
      episodeNumber: index + 1,
      rating,
      votes: 1000,
    })),
  );
}

describe('computeQualityJourney', () => {
  it('returns null when there are no episode ratings', () => {
    expect(computeQualityJourney([], 62)).toBeNull();
  });

  it('averages seasons with a plain mean, rounded to 1 decimal', () => {
    const journey = computeQualityJourney(
      [
        { seasonNumber: 1, episodeNumber: 1, rating: 8.0, votes: 90000 },
        { seasonNumber: 1, episodeNumber: 2, rating: 8.0, votes: 100 },
        { seasonNumber: 1, episodeNumber: 3, rating: 9.0, votes: 100 },
        { seasonNumber: 2, episodeNumber: 1, rating: 7.25, votes: 100 },
        { seasonNumber: 2, episodeNumber: 2, rating: 7.25, votes: 100 },
        { seasonNumber: 2, episodeNumber: 3, rating: 7.4, votes: 100 },
      ],
      20,
    );

    // Plain mean ignores the 90k-vote episode: (8+8+9)/3 = 8.3.
    expect(journey?.seasons).toEqual([
      { season: 1, average: 8.3, ratedEpisodes: 3 },
      { season: 2, average: 7.3, ratedEpisodes: 3 },
    ]);
    expect(journey?.ratedEpisodes).toBe(6);
    expect(journey?.totalEpisodes).toBe(20);
  });

  it('gives thin seasons a null average and keeps them out of the sentence', () => {
    const journey = computeQualityJourney(
      seasonRatings([
        { season: 1, rating: 8.5 },
        { season: 2, rating: 8.4 },
        { season: 3, rating: 5.0, episodes: 2 },
      ]),
      30,
    );

    expect(journey?.seasons[2]).toEqual({
      season: 3,
      average: null,
      ratedEpisodes: 2,
    });
    // The 2-episode season 3 must not turn this into a drop story.
    expect(journey?.sentence).toBe('Steady quality across all 2 seasons.');
  });

  it('withholds the sentence with fewer than 2 averaged seasons', () => {
    const journey = computeQualityJourney(
      seasonRatings([
        { season: 1, rating: 9.0, episodes: 10 },
        { season: 2, rating: 6.0, episodes: 2 },
      ]),
      12,
    );

    expect(journey?.sentence).toBeNull();
  });

  it('withholds the sentence with fewer than 6 rated episodes', () => {
    // Two averaged seasons need 3+3 = 6 rated episodes minimum, so
    // this case is only reachable via thin seasons; assert the guard
    // through a single-season series instead.
    const journey = computeQualityJourney(
      seasonRatings([{ season: 1, rating: 9.0, episodes: 5 }]),
      5,
    );

    expect(journey?.sentence).toBeNull();
    expect(journey?.seasons).toEqual([
      { season: 1, average: 9.0, ratedEpisodes: 5 },
    ]);
  });

  it('calls a flat run steady (range <= 0.4)', () => {
    const journey = computeQualityJourney(
      seasonRatings([
        { season: 1, rating: 8.2 },
        { season: 2, rating: 8.6 },
        { season: 3, rating: 8.4 },
      ]),
      30,
    );

    expect(journey?.sentence).toBe('Steady quality across all 3 seasons.');
  });

  it('names a weak final season after a strong run', () => {
    const journey = computeQualityJourney(
      seasonRatings([
        { season: 1, rating: 8.8 },
        { season: 2, rating: 9.0 },
        { season: 3, rating: 8.9 },
        { season: 4, rating: 7.5 },
      ]),
      40,
    );

    expect(journey?.sentence).toBe('Strong run, weakest final season.');
  });

  it('names the season a sustained drop starts', () => {
    const journey = computeQualityJourney(
      seasonRatings([
        { season: 1, rating: 9.0 },
        { season: 2, rating: 9.1 },
        { season: 3, rating: 9.0 },
        { season: 4, rating: 7.8 },
        { season: 5, rating: 7.6 },
      ]),
      50,
    );

    expect(journey?.sentence).toBe(
      'Great through season 3, drops from season 4.',
    );
  });

  it('does not call a recovering dip a drop', () => {
    const journey = computeQualityJourney(
      seasonRatings([
        { season: 1, rating: 9.0 },
        { season: 2, rating: 7.5 },
        { season: 3, rating: 9.0 },
      ]),
      30,
    );

    expect(journey?.sentence).toBe('Season averages range from 7.5 to 9.0.');
  });

  it('names the season a sustained improvement starts', () => {
    const journey = computeQualityJourney(
      seasonRatings([
        { season: 1, rating: 7.4 },
        { season: 2, rating: 7.6 },
        { season: 3, rating: 8.5 },
        { season: 4, rating: 8.7 },
      ]),
      40,
    );

    expect(journey?.sentence).toBe('Starts slower, gets stronger by season 3.');
  });

  it('falls back to the honest range for a bumpy run', () => {
    const journey = computeQualityJourney(
      seasonRatings([
        { season: 1, rating: 8.0 },
        { season: 2, rating: 8.9 },
        { season: 3, rating: 8.1 },
        { season: 4, rating: 8.6 },
      ]),
      40,
    );

    expect(journey?.sentence).toBe('Season averages range from 8.0 to 8.9.');
  });

  it('does not call a weak show great or strong', () => {
    const journey = computeQualityJourney(
      seasonRatings([
        { season: 1, rating: 6.2 },
        { season: 2, rating: 6.4 },
        { season: 3, rating: 5.2 },
      ]),
      30,
    );

    expect(journey?.sentence).toBe('Season averages range from 5.2 to 6.4.');
  });

  it('sorts seasons even when ratings arrive unordered', () => {
    const journey = computeQualityJourney(
      seasonRatings([
        { season: 2, rating: 8.0 },
        { season: 1, rating: 8.1 },
      ]),
      16,
    );

    expect(journey?.seasons.map((season) => season.season)).toEqual([1, 2]);
  });
});
