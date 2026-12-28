import { describe, expect, it, vi } from 'vitest';
import {
  blendSiteVotes,
  computeExternalScore,
  computeWorthScore,
  recomputeSeriesWorthScore,
  type WorthScorePrisma,
} from './worth-score';

describe('computeExternalScore', () => {
  it('shrinks a high average with few votes toward the prior mean', () => {
    const fewVotes = computeExternalScore({
      tmdb: { rating: 9.8, votes: 12 },
    });
    const proven = computeExternalScore({
      tmdb: { rating: 8.6, votes: 5000 },
    });

    // 9.8 from 12 votes must not outrank 8.6 from 5,000 votes.
    expect(fewVotes.externalScore).toBeCloseTo(7.13, 2);
    expect(proven.externalScore).toBeCloseTo(8.52, 2);
    expect(fewVotes.externalScore as number).toBeLessThan(
      proven.externalScore as number,
    );
  });

  it('combines IMDb and TMDB weighted by effective votes', () => {
    const result = computeExternalScore({
      imdb: { rating: 9.5, votes: 2_000_000 },
      tmdb: { rating: 8.9, votes: 14_000 },
    });

    expect(result.sources).toEqual(['imdb', 'tmdb']);
    // IMDb WR ~9.499 (effective ~999.5), TMDB WR ~8.867 (effective
    // ~245.6): combined ~9.37, pulled toward IMDb but not equal to it.
    expect(result.externalScore).toBeCloseTo(9.37, 2);
    expect(result.externalScore as number).toBeLessThan(9.5);
    expect(result.externalScore as number).toBeGreaterThan(8.9);
  });

  it('uses a single source alone when the other has no data', () => {
    const imdbOnly = computeExternalScore({
      imdb: { rating: 8.0, votes: 1000 },
      tmdb: { rating: 0, votes: 0 },
    });

    expect(imdbOnly.sources).toEqual(['imdb']);
    // (1000/2000)*8 + (1000/2000)*7 = 7.5
    expect(imdbOnly.externalScore).toBeCloseTo(7.5, 10);
  });

  it('returns null with no usable data instead of a fake number', () => {
    expect(computeExternalScore({})).toEqual({
      externalScore: null,
      sources: [],
    });
    expect(
      computeExternalScore({
        imdb: { rating: null, votes: null },
        tmdb: { rating: 0, votes: 0 },
      }).externalScore,
    ).toBeNull();
    expect(
      computeExternalScore({ tmdb: { rating: 8.5, votes: 0 } }).externalScore,
    ).toBeNull();
  });
});

describe('blendSiteVotes', () => {
  it('keeps the external score when there are no site votes', () => {
    expect(blendSiteVotes(8.4, null, 0)).toBe(8.4);
    expect(blendSiteVotes(null, null, 0)).toBeNull();
  });

  it('blends gradually: 25 site votes reach half weight', () => {
    // External 8.0, site average 6.0.
    expect(blendSiteVotes(8.0, 6.0, 1)).toBeCloseTo(7.92, 2);
    expect(blendSiteVotes(8.0, 6.0, 25)).toBeCloseTo(7.0, 10);
    expect(blendSiteVotes(8.0, 6.0, 75)).toBeCloseTo(6.5, 10);
    expect(blendSiteVotes(8.0, 6.0, 975)).toBeCloseTo(6.05, 2);
  });

  it('shrinks site-only votes toward the prior mean', () => {
    // One 10/10 site vote and no external data is not a 10.0 score.
    expect(blendSiteVotes(null, 10, 1)).toBeCloseTo(7.5, 10);
    expect(blendSiteVotes(null, 9, 45)).toBeCloseTo(8.8, 10);
  });
});

describe('computeWorthScore', () => {
  it('worked example: proven series with a few site votes', () => {
    const result = computeWorthScore({
      imdb: { rating: 9.5, votes: 2_000_000 },
      tmdb: { rating: 8.9, votes: 14_000 },
      userAverage: 9.0,
      userCount: 3,
    });

    expect(result.externalScore).toBeCloseTo(9.37, 2);
    expect(result.score).toBeCloseTo(9.33, 2);
    expect(result.sources).toEqual(['imdb', 'tmdb']);
  });

  it('is null when nothing is known', () => {
    expect(computeWorthScore({})).toEqual({
      externalScore: null,
      score: null,
      sources: [],
    });
  });
});

describe('recomputeSeriesWorthScore', () => {
  it('stores external and blended scores from stored inputs', async () => {
    const update = vi.fn().mockResolvedValue({});
    const prisma = {
      series: {
        findUnique: vi.fn().mockResolvedValue({
          imdbRating: 8.0,
          imdbVotes: 1000,
          voteAverage: 0,
          voteCount: 0,
        }),
        update,
      },
      seriesVerdict: {
        aggregate: vi.fn().mockResolvedValue({
          _avg: { score: 6 },
          _count: { _all: 25 },
        }),
      },
    } as unknown as WorthScorePrisma;

    const result = await recomputeSeriesWorthScore(prisma, 42);

    expect(result?.externalScore).toBeCloseTo(7.5, 10);
    expect(result?.score).toBeCloseTo(6.75, 10);
    expect(update).toHaveBeenCalledWith({
      where: { id: 42 },
      data: { externalScore: 7.5, worthScore: 6.75 },
    });
  });

  it('returns null for a missing series without writing', async () => {
    const update = vi.fn();
    const prisma = {
      series: {
        findUnique: vi.fn().mockResolvedValue(null),
        update,
      },
      seriesVerdict: { aggregate: vi.fn() },
    } as unknown as WorthScorePrisma;

    await expect(recomputeSeriesWorthScore(prisma, 9)).resolves.toBeNull();
    expect(update).not.toHaveBeenCalled();
  });
});
