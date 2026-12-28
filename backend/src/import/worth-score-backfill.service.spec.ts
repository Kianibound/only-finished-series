import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import type { ImdbDatasetsService } from './imdb-datasets.service';
import type { TmdbClient } from './tmdb.client';
import {
  formatCoverageReport,
  parseBackfillArgs,
  selectMatchCandidates,
  WorthScoreBackfillService,
} from './worth-score-backfill.service';

const row = (
  id: number,
  imdbId: string | null,
): {
  id: number;
  tmdbId: number;
  title: string;
  imdbId: string | null;
  imdbRating: number | null;
  episodeCount: number;
} => ({
  id,
  tmdbId: id * 10,
  title: `Show ${id}`,
  imdbId,
  imdbRating: null,
  episodeCount: 10,
});

describe('parseBackfillArgs', () => {
  it('parses flags and limit', () => {
    expect(parseBackfillArgs(['--dry-run'])).toMatchObject({ dryRun: true });
    expect(parseBackfillArgs(['--limit', '100'])).toMatchObject({
      limit: 100,
    });
    expect(parseBackfillArgs(['--refresh', '--recompute-only'])).toMatchObject({
      refresh: true,
      recomputeOnly: true,
    });
    expect(parseBackfillArgs([])).toMatchObject({
      dryRun: false,
      refresh: false,
    });
    // No --limit = no cap: one run matches all remaining.
    expect(parseBackfillArgs([]).limit).toBeUndefined();
  });

  it('rejects bad limits and unknown options', () => {
    expect(() => parseBackfillArgs(['--limit', '0'])).toThrow('--limit');
    expect(() => parseBackfillArgs(['--limit'])).toThrow('--limit');
    expect(() => parseBackfillArgs(['--everything'])).toThrow('Unknown');
  });
});

describe('selectMatchCandidates', () => {
  const series = [row(1, null), row(2, 'tt2'), row(3, null), row(4, null)];
  const checkpoint = {
    version: 1 as const,
    updatedAt: '',
    unmatchedTmdbIds: [30],
    refreshedSeriesIds: [],
    imdbAttemptedSeriesIds: [],
  };

  it('skips confirmed-unmatched and bounds the run', () => {
    const { candidates, remaining } = selectMatchCandidates(
      series,
      checkpoint,
      { limit: 1, refresh: false },
    );

    expect(candidates.map((item) => item.id)).toEqual([1]);
    expect(remaining).toBe(1);
  });

  it('without a limit selects all remaining in one run', () => {
    const { candidates, remaining } = selectMatchCandidates(
      series,
      checkpoint,
      { refresh: false },
    );

    // Series 3 is confirmed-unmatched (checkpoint), 2 already matched.
    expect(candidates.map((item) => item.id)).toEqual([1, 4]);
    expect(remaining).toBe(0);
  });

  it('refresh retries unmatched and refreshes matched series', () => {
    const { candidates, remaining } = selectMatchCandidates(
      series,
      checkpoint,
      { limit: 10, refresh: true },
    );

    expect(candidates.map((item) => item.id)).toEqual([1, 3, 4, 2]);
    expect(remaining).toBe(0);
  });

  it('refresh skips series already refreshed in this cycle (resume)', () => {
    const { candidates } = selectMatchCandidates(
      series,
      { ...checkpoint, refreshedSeriesIds: [2] },
      { limit: 10, refresh: true },
    );

    expect(candidates.map((item) => item.id)).toEqual([1, 3, 4]);
  });
});

describe('formatCoverageReport', () => {
  it('prints counts and percentages', () => {
    const lines = formatCoverageReport({
      totalSeries: 100,
      withImdbId: 90,
      withImdbRating: 80,
      withEpisodeRatings: 70,
      episodeRatingRows: 420,
      totalEpisodes: 600,
      withWorthScore: 99,
      withExternalScore: 95,
    });

    expect(lines.join('\n')).toContain('90 (90.0%)');
    expect(lines.join('\n')).toContain('420 of 600 episodes (70.0%)');
  });
});

describe('WorthScoreBackfillService dry-run', () => {
  it('writes nothing and fetches nothing', async () => {
    const seriesUpdate = vi.fn();
    const fetchSeriesDetails = vi.fn();
    const prisma = {
      series: {
        findMany: vi.fn().mockResolvedValue([row(1, null), row(2, 'tt2')]),
        count: vi.fn().mockResolvedValue(2),
        aggregate: vi.fn().mockResolvedValue({ _sum: { episodeCount: 20 } }),
        update: seriesUpdate,
      },
      episodeRating: {
        count: vi.fn().mockResolvedValue(0),
        groupBy: vi.fn().mockResolvedValue([]),
      },
    } as unknown as PrismaService;
    const datasets = {
      hasCachedDataset: vi.fn().mockResolvedValue(false),
    } as unknown as ImdbDatasetsService;
    const service = new WorthScoreBackfillService(
      prisma,
      { fetchSeriesDetails } as unknown as TmdbClient,
      datasets,
      new ConfigService({ WORTH_SCORE_CHECKPOINT_PATH: 'off' }),
    );

    const summary = await service.backfill({ dryRun: true });

    expect(summary.dryRun).toBe(true);
    expect(summary.matchCandidates).toBe(1);
    expect(summary.recomputed).toBe(0);
    expect(seriesUpdate).not.toHaveBeenCalled();
    expect(fetchSeriesDetails).not.toHaveBeenCalled();
  });
});

describe('WorthScoreBackfillService match + apply', () => {
  it('matches via TMDB external_ids, applies IMDb data, recomputes', async () => {
    const seriesRows = [row(1, null)];
    const seriesUpdate = vi.fn().mockResolvedValue({});
    const prisma = {
      series: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce(seriesRows)
          .mockResolvedValueOnce([
            { id: 1, imdbId: 'tt0903747', imdbRating: null },
          ])
          .mockResolvedValueOnce([{ id: 1 }]),
        findUnique: vi
          .fn()
          .mockImplementation(
            (args: { where: { id?: number; imdbId?: string } }) =>
              Promise.resolve(
                args.where.imdbId
                  ? null
                  : {
                      imdbRating: 9.5,
                      imdbVotes: 2000000,
                      voteAverage: 8.9,
                      voteCount: 14000,
                    },
              ),
          ),
        update: seriesUpdate,
        count: vi.fn().mockResolvedValue(1),
        aggregate: vi.fn().mockResolvedValue({ _sum: { episodeCount: 62 } }),
      },
      seriesVerdict: {
        aggregate: vi.fn().mockResolvedValue({
          _avg: { score: null },
          _count: { _all: 0 },
        }),
      },
      episodeRating: {
        count: vi.fn().mockResolvedValue(2),
        groupBy: vi.fn().mockResolvedValue([]),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        createMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
    } as unknown as PrismaService;
    const datasets = {
      hasCachedDataset: vi.fn().mockResolvedValue(true),
      ensureDataset: vi.fn().mockResolvedValue(undefined),
      loadRatings: vi
        .fn()
        .mockResolvedValue(
          new Map([['tt0903747', { rating: 9.5, votes: 2000000 }]]),
        ),
      loadEpisodeRatings: vi.fn().mockResolvedValue(
        new Map([
          [
            'tt0903747',
            [
              { seasonNumber: 1, episodeNumber: 1, rating: 8.1, votes: 1000 },
              { seasonNumber: 1, episodeNumber: 2, rating: 8.4, votes: 900 },
            ],
          ],
        ]),
      ),
    } as unknown as ImdbDatasetsService;
    const service = new WorthScoreBackfillService(
      prisma,
      {
        fetchSeriesDetails: vi.fn().mockResolvedValue({
          external_ids: { imdb_id: 'tt0903747' },
          vote_average: 8.9,
          vote_count: 14000,
        }),
      } as unknown as TmdbClient,
      datasets,
      new ConfigService({ WORTH_SCORE_CHECKPOINT_PATH: 'off' }),
    );

    const summary = await service.backfill({ limit: 10 });

    expect(summary.matched).toBe(1);
    expect(summary.unmatched).toBe(0);
    expect(summary.withImdbRatingApplied).toBe(1);
    expect(summary.episodeRowsApplied).toBe(2);
    expect(summary.recomputed).toBe(1);
    expect(seriesUpdate).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { voteAverage: 8.9, voteCount: 14000, imdbId: 'tt0903747' },
    });
  });
});
