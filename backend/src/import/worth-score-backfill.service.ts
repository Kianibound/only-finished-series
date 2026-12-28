import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../database/prisma.service';
import { recomputeSeriesWorthScore } from '../worth-score/worth-score';
import { ImdbDatasetsService } from './imdb-datasets.service';
import { applyImdbRatings } from './imdb-ratings.writer';
import { isTmdbStopError, TmdbClient } from './tmdb.client';

/**
 * Worth-score backfill for existing series. Three bounded, resumable
 * phases (see the script header for the exact commands):
 *   A. Match: series without an IMDb id get one from TMDB
 *      external_ids (exact id, never title/year guessing). TMDB calls
 *      go through TmdbClient pacing (250ms between requests). By
 *      default one run matches ALL remaining series — the catalogue
 *      is ~7,400 series, so a small per-run cap would mean many
 *      manual re-runs; --limit N bounds a run when wanted.
 *      Confirmed-unmatched and (in --refresh) already-refreshed ids
 *      are checkpointed in data/worth-score-backfill-checkpoint.json
 *      so an interrupted run resumes instead of restarting.
 *   B. IMDb data: series/episode ratings from the local IMDb dataset
 *      files (downloaded by this explicit run when missing), one
 *      stream per file for the whole batch.
 *   C. Recompute: every stored worth score from stored inputs.
 * Finally a coverage report is printed from the database — the real
 * matched/rated/episode percentages only exist after this runs on
 * the machine that holds the DB and the dataset files.
 */
/**
 * Sanity guard for an explicit --limit only. The default (no --limit)
 * matches every remaining series in one run; this cap just rejects
 * absurd values and sits far above the ~7,400-series catalogue.
 */
export const WORTH_SCORE_BACKFILL_MAX_LIMIT = 100_000;
const MATCH_BATCH_SIZE = 5;
const MATCH_BATCH_DELAY_MS = 500;
/** TmdbClient default pacing; used only for the time estimate. */
const TMDB_PACING_MS_PER_REQUEST = 250;
const MATCH_PROGRESS_EVERY = 100;
const PROGRESS_EVERY = 250;

export interface WorthScoreBackfillOptions {
  dryRun?: boolean;
  limit?: number;
  refresh?: boolean;
  recomputeOnly?: boolean;
}

export interface WorthScoreCoverage {
  totalSeries: number;
  withImdbId: number;
  withImdbRating: number;
  withEpisodeRatings: number;
  episodeRatingRows: number;
  totalEpisodes: number;
  withWorthScore: number;
  withExternalScore: number;
}

export interface WorthScoreBackfillSummary {
  dryRun: boolean;
  matchCandidates: number;
  matchAttempted: number;
  matched: number;
  unmatched: number;
  matchFailed: number;
  matchRemaining: number;
  imdbTargets: number;
  withImdbRatingApplied: number;
  withEpisodesApplied: number;
  episodeRowsApplied: number;
  recomputed: number;
  stoppedReason?: string;
  coverage: WorthScoreCoverage;
}

interface BackfillCheckpoint {
  version: 1;
  updatedAt: string;
  /** TMDB ids confirmed to have no IMDb id (skip unless --refresh). */
  unmatchedTmdbIds: number[];
  /** Series ids whose TMDB data a --refresh cycle already updated. */
  refreshedSeriesIds: number[];
  /**
   * Series ids the IMDb phase already attempted. Some series simply
   * have no IMDb rating/episode rows; without this, every re-run
   * would re-stream both dataset files for them. --refresh retries.
   */
  imdbAttemptedSeriesIds: number[];
}

interface SeriesRow {
  id: number;
  tmdbId: number;
  title: string;
  imdbId: string | null;
  imdbRating: number | null;
  episodeCount: number;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function percent(part: number, total: number): string {
  return total === 0 ? 'n/a' : `${((part / total) * 100).toFixed(1)}%`;
}

export function formatCoverageReport(coverage: WorthScoreCoverage): string[] {
  return [
    `Coverage: ${coverage.totalSeries} series total`,
    `  with IMDb id:        ${coverage.withImdbId} (${percent(coverage.withImdbId, coverage.totalSeries)})`,
    `  with IMDb rating:    ${coverage.withImdbRating} (${percent(coverage.withImdbRating, coverage.totalSeries)})`,
    `  with episode ratings: ${coverage.withEpisodeRatings} series (${percent(coverage.withEpisodeRatings, coverage.totalSeries)}), ` +
      `${coverage.episodeRatingRows} of ${coverage.totalEpisodes} episodes (${percent(coverage.episodeRatingRows, coverage.totalEpisodes)})`,
    `  with worth score:    ${coverage.withWorthScore} (${percent(coverage.withWorthScore, coverage.totalSeries)})`,
    `  with external score: ${coverage.withExternalScore} (${percent(coverage.withExternalScore, coverage.totalSeries)})`,
  ];
}

/**
 * Rough match-phase duration: one TMDB request per series at 250ms
 * pacing, plus the 500ms pause after each batch of 5. Network
 * latency adds a little on top, so this is a floor, not a promise.
 */
export function estimateMatchMinutes(candidates: number): number {
  const perSeriesMs =
    TMDB_PACING_MS_PER_REQUEST + MATCH_BATCH_DELAY_MS / MATCH_BATCH_SIZE;

  return Math.max(1, Math.ceil((candidates * perSeriesMs) / 60_000));
}

/**
 * Phase A candidates: unmatched series first (exact IMDb id lookup),
 * then — only in --refresh — already-matched series whose TMDB vote
 * numbers this refresh cycle has not updated yet. Without a limit
 * every remaining series is selected (one run finishes the job);
 * with --limit the rest stay for the next run (resume).
 */
export function selectMatchCandidates(
  series: SeriesRow[],
  checkpoint: BackfillCheckpoint,
  options: { limit?: number; refresh: boolean },
): { candidates: SeriesRow[]; remaining: number } {
  const unmatchedKnown = new Set(checkpoint.unmatchedTmdbIds);
  const refreshed = new Set(checkpoint.refreshedSeriesIds);
  const needsMatch = series.filter(
    (item) =>
      item.imdbId === null &&
      (options.refresh || !unmatchedKnown.has(item.tmdbId)),
  );
  const needsRefresh = options.refresh
    ? series.filter((item) => item.imdbId !== null && !refreshed.has(item.id))
    : [];
  const all = [...needsMatch, ...needsRefresh];

  if (options.limit === undefined) {
    return { candidates: all, remaining: 0 };
  }

  return {
    candidates: all.slice(0, options.limit),
    remaining: Math.max(0, all.length - options.limit),
  };
}

@Injectable()
export class WorthScoreBackfillService {
  private readonly logger = new Logger(WorthScoreBackfillService.name);
  private readonly checkpointPath: string | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tmdbClient: TmdbClient,
    private readonly imdbDatasets: ImdbDatasetsService,
    configService: ConfigService,
  ) {
    const configured = configService
      .get<string>('WORTH_SCORE_CHECKPOINT_PATH')
      ?.trim();
    this.checkpointPath =
      configured === 'off'
        ? null
        : configured ||
          join(process.cwd(), 'data', 'worth-score-backfill-checkpoint.json');
  }

  async backfill(
    options: WorthScoreBackfillOptions = {},
  ): Promise<WorthScoreBackfillSummary> {
    const dryRun = options.dryRun ?? false;
    const refresh = options.refresh ?? false;
    // No --limit = match all remaining in this one run.
    const limit =
      options.limit === undefined
        ? undefined
        : Math.min(
            Math.max(1, Math.floor(options.limit)),
            WORTH_SCORE_BACKFILL_MAX_LIMIT,
          );
    const checkpoint = await this.readCheckpoint();
    const series = await this.prisma.series.findMany({
      select: {
        id: true,
        tmdbId: true,
        title: true,
        imdbId: true,
        imdbRating: true,
        episodeCount: true,
      },
      orderBy: { id: 'asc' },
    });
    const { candidates, remaining } = options.recomputeOnly
      ? { candidates: [] as SeriesRow[], remaining: 0 }
      : selectMatchCandidates(series, checkpoint, { limit, refresh });

    const summary: WorthScoreBackfillSummary = {
      dryRun,
      matchCandidates: candidates.length,
      matchAttempted: 0,
      matched: 0,
      unmatched: 0,
      matchFailed: 0,
      matchRemaining: remaining,
      imdbTargets: 0,
      withImdbRatingApplied: 0,
      withEpisodesApplied: 0,
      episodeRowsApplied: 0,
      recomputed: 0,
      coverage: await this.coverage(),
    };

    if (dryRun) {
      const ratingsCached = await this.imdbDatasets.hasCachedDataset('ratings');
      const episodeCached = await this.imdbDatasets.hasCachedDataset('episode');
      this.logger.log(
        `DRY RUN — nothing will be written, downloaded or fetched. ` +
          `Plan: match ${candidates.length} series via TMDB in one run ` +
          `(estimated ${estimateMatchMinutes(candidates.length)} min at ` +
          `TMDB pacing; ${remaining} more would remain for later runs), ` +
          `then apply ` +
          `IMDb ratings/episodes (title.ratings cached: ${ratingsCached}, ` +
          `title.episode cached: ${episodeCached}; missing files would ` +
          `be downloaded), then recompute all ${series.length} scores.`,
      );
      for (const line of formatCoverageReport(summary.coverage)) {
        this.logger.log(line);
      }
      return summary;
    }

    if (!options.recomputeOnly) {
      await this.matchPhase(candidates, checkpoint, summary, refresh);
      await this.imdbPhase(refresh, summary, checkpoint);
    }

    // Phase C: recompute every score (site votes may have moved).
    const all = await this.prisma.series.findMany({
      select: { id: true },
      orderBy: { id: 'asc' },
    });

    for (const [index, item] of all.entries()) {
      await recomputeSeriesWorthScore(this.prisma, item.id);
      summary.recomputed += 1;

      if ((index + 1) % 200 === 0 || index + 1 === all.length) {
        this.logger.log(`[recompute] ${index + 1}/${all.length} scores`);
      }
    }

    summary.coverage = await this.coverage();

    for (const line of formatCoverageReport(summary.coverage)) {
      this.logger.log(line);
    }

    if (summary.matchRemaining > 0 || summary.stoppedReason) {
      this.logger.warn(
        'Backfill is not finished: run the same command again to ' +
          'resume (checkpointed progress is kept).',
      );
    }

    return summary;
  }

  private async matchPhase(
    candidates: SeriesRow[],
    checkpoint: BackfillCheckpoint,
    summary: WorthScoreBackfillSummary,
    refresh: boolean,
  ): Promise<void> {
    if (candidates.length === 0) {
      this.logger.log('[match] nothing to match');
      return;
    }

    const startedAt = Date.now();
    this.logger.log(
      `[match] ${candidates.length} series this run ` +
        `(${summary.matchRemaining} remain for later runs); ` +
        `estimated ~${estimateMatchMinutes(candidates.length)} min ` +
        '(TMDB pacing 250ms/request + batch delay; progress every ' +
        `${MATCH_PROGRESS_EVERY} series, checkpointed per batch — ` +
        'safe to stop and re-run to resume)',
    );
    const unmatchedKnown = new Set(checkpoint.unmatchedTmdbIds);
    const refreshed = new Set(checkpoint.refreshedSeriesIds);

    for (
      let offset = 0;
      offset < candidates.length;
      offset += MATCH_BATCH_SIZE
    ) {
      const batch = candidates.slice(offset, offset + MATCH_BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(async (item) => {
          const details = await this.tmdbClient.fetchSeriesDetails(item.tmdbId);
          const imdbId = details.external_ids?.imdb_id?.trim() || null;
          // Refresh TMDB vote numbers while we are here: they are a
          // worth-score input and otherwise only move on re-import.
          const voteData = {
            voteAverage: Number.isFinite(details.vote_average)
              ? details.vote_average
              : undefined,
            voteCount: Number.isFinite(details.vote_count)
              ? details.vote_count
              : undefined,
          };

          if (!imdbId) {
            await this.prisma.series.update({
              where: { id: item.id },
              data: voteData,
            });
            return 'unmatched' as const;
          }

          const clash = await this.prisma.series.findUnique({
            where: { imdbId },
            select: { id: true, tmdbId: true },
          });

          if (clash && clash.id !== item.id) {
            this.logger.warn(
              `IMDb id ${imdbId} for "${item.title}" (TMDB ${item.tmdbId}) ` +
                `already belongs to TMDB ${clash.tmdbId} — leaving it ` +
                'unmatched; check the TMDB external_ids data',
            );
            await this.prisma.series.update({
              where: { id: item.id },
              data: voteData,
            });
            return 'unmatched' as const;
          }

          await this.prisma.series.update({
            where: { id: item.id },
            data: { ...voteData, imdbId },
          });
          return 'matched' as const;
        }),
      );

      let stopError: unknown = null;

      results.forEach((result, index) => {
        const item = batch[index] as SeriesRow;
        summary.matchAttempted += 1;

        if (result.status === 'fulfilled') {
          if (result.value === 'matched') {
            summary.matched += 1;
            unmatchedKnown.delete(item.tmdbId);
          } else {
            summary.unmatched += 1;
            unmatchedKnown.add(item.tmdbId);
          }

          if (refresh) {
            refreshed.add(item.id);
          }
        } else {
          summary.matchFailed += 1;

          if (isTmdbStopError(result.reason)) {
            stopError = result.reason;
          } else {
            this.logger.warn(
              `[match] failed for "${item.title}" (TMDB ${item.tmdbId}): ` +
                `${result.reason instanceof Error ? result.reason.message : 'unknown error'} ` +
                '— will retry on the next run',
            );
          }
        }
      });

      checkpoint.unmatchedTmdbIds = [...unmatchedKnown];
      checkpoint.refreshedSeriesIds = [...refreshed];
      await this.writeCheckpoint(checkpoint);

      const done = Math.min(offset + MATCH_BATCH_SIZE, candidates.length);
      const crossedProgressMark =
        Math.floor(done / MATCH_PROGRESS_EVERY) >
        Math.floor(offset / MATCH_PROGRESS_EVERY);

      if (crossedProgressMark || done === candidates.length || stopError) {
        const elapsedMinutes = (Date.now() - startedAt) / 60_000;
        const etaMinutes =
          done > 0
            ? Math.ceil((elapsedMinutes / done) * (candidates.length - done))
            : 0;
        this.logger.log(
          `[match] ${done}/${candidates.length} done — matched ` +
            `${summary.matched}, unmatched ${summary.unmatched}, ` +
            `failed ${summary.matchFailed} ` +
            `(${elapsedMinutes.toFixed(1)} min elapsed, ` +
            `~${etaMinutes} min left)`,
        );
      }

      if (stopError) {
        summary.stoppedReason =
          stopError instanceof Error ? stopError.message : 'TMDB stopped';
        summary.matchRemaining += candidates.length - summary.matchAttempted;
        this.logger.error(
          `[match] stopped early: ${summary.stoppedReason}. ` +
            'Progress is checkpointed; re-run to resume.',
        );
        return;
      }

      if (offset + MATCH_BATCH_SIZE < candidates.length) {
        await delay(MATCH_BATCH_DELAY_MS);
      }
    }

    // A completed refresh cycle starts clean next time.
    if (refresh && summary.matchRemaining === 0) {
      checkpoint.refreshedSeriesIds = [];
      await this.writeCheckpoint(checkpoint);
    }
  }

  private async imdbPhase(
    refresh: boolean,
    summary: WorthScoreBackfillSummary,
    checkpoint: BackfillCheckpoint,
  ): Promise<void> {
    const [series, episodeCounts] = await Promise.all([
      this.prisma.series.findMany({
        where: { imdbId: { not: null } },
        select: { id: true, imdbId: true, imdbRating: true },
        orderBy: { id: 'asc' },
      }),
      this.prisma.episodeRating.groupBy({
        by: ['seriesId'],
        _count: { _all: true },
      }),
    ]);
    const withEpisodes = new Set(
      episodeCounts
        .filter((row) => row._count._all > 0)
        .map((row) => row.seriesId),
    );
    const attempted = new Set(checkpoint.imdbAttemptedSeriesIds);
    const targets = series.filter(
      (item) =>
        refresh ||
        ((item.imdbRating === null || !withEpisodes.has(item.id)) &&
          !attempted.has(item.id)),
    );
    summary.imdbTargets = targets.length;

    if (targets.length === 0) {
      this.logger.log('[imdb] every matched series already has IMDb data');
      return;
    }

    this.logger.log(
      `[imdb] applying IMDb ratings/episodes to ${targets.length} series ` +
        '(downloading dataset files first if missing)',
    );
    const applied = await applyImdbRatings(
      this.prisma,
      this.imdbDatasets,
      targets.map((item) => ({ id: item.id, imdbId: item.imdbId })),
      {
        downloadMissing: true,
        refreshDatasets: refresh,
        onProgress: (stage, done, total) => {
          if (done % PROGRESS_EVERY === 0 || done === total) {
            this.logger.log(`[imdb:${stage}] ${done}/${total}`);
          }
        },
      },
    );
    checkpoint.imdbAttemptedSeriesIds = [
      ...new Set([...attempted, ...targets.map((item) => item.id)]),
    ];
    await this.writeCheckpoint(checkpoint);
    summary.withImdbRatingApplied = applied.withRating;
    summary.withEpisodesApplied = applied.withEpisodes;
    summary.episodeRowsApplied = applied.episodeRows;
    this.logger.log(
      `[imdb] IMDb rating stored for ${applied.withRating}, episode ` +
        `ratings for ${applied.withEpisodes} series ` +
        `(${applied.episodeRows} episode rows)`,
    );
  }

  private async coverage(): Promise<WorthScoreCoverage> {
    const [
      totalSeries,
      withImdbId,
      withImdbRating,
      withWorthScore,
      withExternalScore,
      episodeRows,
      episodeSeries,
      episodeTotal,
    ] = await Promise.all([
      this.prisma.series.count(),
      this.prisma.series.count({ where: { imdbId: { not: null } } }),
      this.prisma.series.count({ where: { imdbRating: { not: null } } }),
      this.prisma.series.count({ where: { worthScore: { not: null } } }),
      this.prisma.series.count({
        where: { externalScore: { not: null } },
      }),
      this.prisma.episodeRating.count(),
      this.prisma.episodeRating.groupBy({ by: ['seriesId'] }),
      this.prisma.series.aggregate({ _sum: { episodeCount: true } }),
    ]);

    return {
      totalSeries,
      withImdbId,
      withImdbRating,
      withEpisodeRatings: episodeSeries.length,
      episodeRatingRows: episodeRows,
      totalEpisodes: episodeTotal._sum.episodeCount ?? 0,
      withWorthScore,
      withExternalScore,
    };
  }

  private async readCheckpoint(): Promise<BackfillCheckpoint> {
    const empty: BackfillCheckpoint = {
      version: 1,
      updatedAt: new Date().toISOString(),
      unmatchedTmdbIds: [],
      refreshedSeriesIds: [],
      imdbAttemptedSeriesIds: [],
    };

    if (!this.checkpointPath) {
      return empty;
    }

    try {
      const parsed = JSON.parse(
        await readFile(this.checkpointPath, 'utf8'),
      ) as Partial<BackfillCheckpoint>;

      if (parsed.version !== 1) {
        return empty;
      }

      return {
        version: 1,
        updatedAt: parsed.updatedAt ?? empty.updatedAt,
        unmatchedTmdbIds: Array.isArray(parsed.unmatchedTmdbIds)
          ? parsed.unmatchedTmdbIds.filter(Number.isInteger)
          : [],
        refreshedSeriesIds: Array.isArray(parsed.refreshedSeriesIds)
          ? parsed.refreshedSeriesIds.filter(Number.isInteger)
          : [],
        imdbAttemptedSeriesIds: Array.isArray(parsed.imdbAttemptedSeriesIds)
          ? parsed.imdbAttemptedSeriesIds.filter(Number.isInteger)
          : [],
      };
    } catch {
      return empty;
    }
  }

  private async writeCheckpoint(checkpoint: BackfillCheckpoint): Promise<void> {
    if (!this.checkpointPath) {
      return;
    }

    if (
      checkpoint.unmatchedTmdbIds.length === 0 &&
      checkpoint.refreshedSeriesIds.length === 0 &&
      checkpoint.imdbAttemptedSeriesIds.length === 0
    ) {
      await rm(this.checkpointPath, { force: true });
      return;
    }

    await mkdir(dirname(this.checkpointPath), { recursive: true });
    await writeFile(
      this.checkpointPath,
      `${JSON.stringify(
        { ...checkpoint, updatedAt: new Date().toISOString() },
        null,
        2,
      )}\n`,
      'utf8',
    );
  }
}

/** CLI options for worth-score-backfill.script.ts. */
export function parseBackfillArgs(args: string[]): WorthScoreBackfillOptions {
  const options: WorthScoreBackfillOptions = {
    dryRun: args.includes('--dry-run'),
    refresh: args.includes('--refresh'),
    recomputeOnly: args.includes('--recompute-only'),
  };
  const limitIndex = args.indexOf('--limit');

  if (limitIndex !== -1) {
    const value = Number(args[limitIndex + 1]);

    if (!Number.isInteger(value) || value < 1) {
      throw new Error(
        '--limit needs a positive integer (omit --limit to match ' +
          `all remaining series in one run; max ` +
          `${WORTH_SCORE_BACKFILL_MAX_LIMIT})`,
      );
    }

    options.limit = value;
  }

  const known = new Set([
    '--dry-run',
    '--refresh',
    '--recompute-only',
    '--limit',
  ]);
  const unknown = args.filter(
    (arg, index) =>
      arg.startsWith('--') && !known.has(arg) && args[index - 1] !== '--limit',
  );

  if (unknown.length > 0) {
    throw new Error(
      `Unknown option(s): ${unknown.join(', ')}. Use --dry-run, ` +
        '--limit N, --refresh or --recompute-only.',
    );
  }

  return options;
}
