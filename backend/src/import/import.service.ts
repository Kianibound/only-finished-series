import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../database/prisma.service';
import { CreditsService } from './credits.service';
import { mapTmdbSeries } from './import.mapper';
import type {
  ImportDiscoveredOptions,
  ImportGenre,
  ImportNetwork,
  ImportProgressEvent,
  ImportSummary,
  SeriesImportData,
  WeeklyCheckOptions,
  WeeklyCheckSummary,
} from './import.types';
import { ImportVerificationService } from './import.verification.service';
import { ImdbDatasetsService } from './imdb-datasets.service';
import {
  dim,
  finishProgress,
  formatWeeklyCheckHeader,
  green,
  printLine,
  printProgress,
} from './terminal-output';
import { TmdbClient } from './tmdb.client';
import type {
  TmdbDiscoverItem,
  TmdbSeriesDetailsWithCredits,
} from './tmdb.types';
import type { VerificationIssue } from './verification.types';

const DEFAULT_IMPORT_LIMIT = 200;
const MAX_IMPORT_LIMIT = 2000;
const DEFAULT_RATING_IMPORT_LIMIT = 1000;
const MAX_RATING_IMPORT_LIMIT = 2000;
const DETAIL_BATCH_SIZE = 5;
const BATCH_DELAY_MS = 150;
const DEFAULT_WEEKLY_CHECK_DAYS = 14;
const MAX_WEEKLY_CHECK_DAYS = 365;
const WEEKLY_CHECK_DISCOVER_LIMIT = 1000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * First day (YYYY-MM-DD, UTC) of the weekly-check window: `sinceDays` days
 * before `now`. Pure for testability; the service passes `new Date()`.
 */
export function weeklyCheckSinceDate(
  sinceDays: number,
  now: Date = new Date(),
): string {
  const since = new Date(now);
  since.setUTCDate(since.getUTCDate() - sinceDays);
  return since.toISOString().slice(0, 10);
}

@Injectable()
export class ImportService {
  private readonly logger = new Logger(ImportService.name);

  constructor(
    private readonly tmdbClient: TmdbClient,
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly verificationService: ImportVerificationService,
    private readonly creditsService: CreditsService,
    private readonly imdbDatasets: ImdbDatasetsService,
  ) {}

  async run(): Promise<ImportSummary> {
    const limit = this.getImportLimit();
    this.logger.log(`Starting TMDB import (limit: ${limit})`);

    const discovered = await this.tmdbClient.fetchEndedSeries(limit);
    return this.importDiscovered(discovered);
  }

  async runRated(): Promise<ImportSummary> {
    const limit = this.getRatingImportLimit();
    this.logger.log(`Starting TMDB rating import (limit: ${limit})`);

    const discovered = await this.tmdbClient.fetchEndedSeriesByRating(limit);
    return this.importDiscovered(discovered);
  }

  async probeCanceledStatusValue(): Promise<{
    ok: boolean;
    checked: number;
    statuses: string[];
  }> {
    const probe = await this.tmdbClient.verifyCanceledStatusValue();
    this.logger.log(
      `Canceled status probe (with_status=4): checked=${probe.checked} statuses=${JSON.stringify(
        probe.statuses,
      )}`,
    );

    return probe;
  }

  async runCanceled(): Promise<ImportSummary> {
    const limit = this.getImportLimit();
    this.logger.log(`Starting TMDB canceled import (limit: ${limit})`);

    const discovered = await this.tmdbClient.fetchCanceledSeries(limit);
    return this.importDiscovered(discovered);
  }

  async runCanceledRated(): Promise<ImportSummary> {
    const limit = this.getRatingImportLimit();
    this.logger.log(`Starting TMDB canceled rating import (limit: ${limit})`);

    const discovered = await this.tmdbClient.fetchCanceledSeriesByRating(limit);
    return this.importDiscovered(discovered);
  }

  /**
   * Weekly check for newly finished series: discovers ended/canceled shows
   * whose finale aired inside the window (default 14 days, covering a
   * missed week plus TMDB status lag), skips ids already in the DB with a
   * single query BEFORE fetching details, and runs the rest through the
   * normal pipeline (details -> map -> verify -> upsert; unverified series
   * go to the review list, same policy as a normal import).
   *
   * Dry-run only reads: it reports the candidates and imports/writes
   * nothing (verify() is never called, so no review entries are written).
   * The check is stateless and window-based; there is no backfill of old
   * missed series here.
   */
  async runWeeklyCheck(
    options: WeeklyCheckOptions = {},
  ): Promise<WeeklyCheckSummary> {
    const sinceDays = this.getWeeklyCheckWindowDays(options.sinceDays);
    const since = weeklyCheckSinceDate(sinceDays);
    const dryRun = options.dryRun ?? false;

    printLine(formatWeeklyCheckHeader({ since, sinceDays, dryRun }));

    const [ended, canceled] = await Promise.all([
      this.tmdbClient.fetchRecentlyEndedSeries(
        since,
        WEEKLY_CHECK_DISCOVER_LIMIT,
      ),
      this.tmdbClient.fetchRecentlyCanceledSeries(
        since,
        WEEKLY_CHECK_DISCOVER_LIMIT,
      ),
    ]);

    const byId = new Map<number, TmdbDiscoverItem>();

    for (const item of [...ended, ...canceled]) {
      if (!byId.has(item.id)) {
        byId.set(item.id, item);
      }
    }

    const discovered = [...byId.values()];

    let knownIds = new Set<number>();

    if (discovered.length > 0) {
      const known = await this.prisma.series.findMany({
        where: { tmdbId: { in: discovered.map((item) => item.id) } },
        select: { tmdbId: true },
      });
      knownIds = new Set(known.map((row) => row.tmdbId));
    }

    const newCandidates = discovered.filter((item) => !knownIds.has(item.id));
    const alreadyKnown = discovered.length - newCandidates.length;

    printLine(
      `Found ${discovered.length} recently finished series — ` +
        `${alreadyKnown} already in your library, ${newCandidates.length} ` +
        `new to check`,
    );

    if (dryRun) {
      const wouldCheck = newCandidates.map((item) => ({
        tmdbId: item.id,
        name: item.name,
      }));
      const summary: WeeklyCheckSummary = {
        discovered: discovered.length,
        mapped: 0,
        imported: 0,
        skipped: 0,
        failed: 0,
        importedSeries: [],
        alreadyKnown,
        newCandidates: newCandidates.length,
        wouldCheck,
        mappingSkipped: 0,
        reviewListed: 0,
      };

      return summary;
    }

    if (newCandidates.length > 0) {
      printLine(dim('Checking each new series against the other sources…'));
    }

    const onProgress = (event: ImportProgressEvent): void => {
      if (event.outcome === 'imported') {
        printLine(green(`✓ Imported: ${event.name}`));
      }

      printProgress(event.done, event.total, event.name);
    };

    const importSummary = await this.importDiscovered(newCandidates, {
      onProgress,
      quiet: true,
    });
    finishProgress();

    const summary: WeeklyCheckSummary = {
      ...importSummary,
      discovered: discovered.length,
      alreadyKnown,
      newCandidates: newCandidates.length,
      // Stage split, counted directly in importDetails: mapping failures
      // never reach verification, verification failures go to the review
      // list. Exact even when an upsert fails (that lands in `failed`).
      mappingSkipped: importSummary.mappingSkipped ?? 0,
      reviewListed: importSummary.reviewListed ?? 0,
    };

    return summary;
  }

  private getWeeklyCheckWindowDays(sinceDays?: number): number {
    if (!sinceDays || !Number.isFinite(sinceDays) || sinceDays <= 0) {
      return DEFAULT_WEEKLY_CHECK_DAYS;
    }

    return Math.min(Math.floor(sinceDays), MAX_WEEKLY_CHECK_DAYS);
  }

  /**
   * One-off exception path (ticket 29c): import a single series by TMDB id,
   * waiving only the listed TVmaze fields. Used for Fargo (status) and
   * Attack on Titan (episodeCount — TMDB 87 vs TVmaze 89, which counts two
   * specials; all other fields agree). The caller is expected to hardcode
   * the id and the waived fields.
   */
  async runForcedImport(
    tmdbId: number,
    waivedFields: VerificationIssue['field'][] = ['status'],
  ): Promise<ImportSummary> {
    this.logger.log(`Starting forced TMDB import for series ${tmdbId}`);

    const summary: ImportSummary = {
      discovered: 1,
      mapped: 0,
      imported: 0,
      skipped: 0,
      failed: 0,
      importedSeries: [],
    };

    let details: TmdbSeriesDetailsWithCredits;

    try {
      details = await this.tmdbClient.fetchSeriesDetailsWithCredits(tmdbId);
    } catch (error) {
      summary.failed += 1;
      this.logger.error(
        `Failed to fetch TMDB series ${tmdbId}: ${getErrorMessage(error)}`,
      );

      return summary;
    }

    const result = mapTmdbSeries(details);

    if (!result.ok) {
      summary.skipped += 1;
      this.logger.warn(
        `Skipping TMDB series ${result.tmdbId}: ${result.reason}`,
      );

      return summary;
    }

    summary.mapped = 1;

    const verification = await this.verificationService.verify(result.data);
    const blockingIssues = verification.ok
      ? []
      : verification.issues.filter(
          (issue) => !waivedFields.includes(issue.field),
        );

    if (blockingIssues.length > 0) {
      summary.skipped += 1;
      this.logger.warn(
        `Skipping forced TMDB series ${tmdbId}: verification failed (${blockingIssues
          .map((issue) => issue.field)
          .join(', ')})`,
      );

      return summary;
    }

    if (!verification.ok) {
      this.logger.warn(
        `Allowing TMDB series ${tmdbId} despite the TVmaze ${waivedFields.join(
          ', ',
        )} mismatch (one-off exception)`,
      );
    }

    try {
      const genreIds = await this.ensureGenres(result.data.genres);
      const networkIds = await this.ensureNetworks(result.data.networks);
      const record = await this.upsertSeries(result.data, genreIds, networkIds);

      await this.creditsService.upsertCreditsForSeries(
        record.id,
        result.data.credits,
      );

      summary.imported = 1;
      (summary.importedSeries ??= []).push({
        tmdbId: result.data.tmdbId,
        name: result.data.title,
      });
    } catch (error) {
      summary.failed += 1;
      this.logger.error(
        `Failed to import TMDB series ${tmdbId}: ${getErrorMessage(error)}`,
      );
    }

    this.logger.log(
      `Forced import complete for TMDB series ${tmdbId}: ${JSON.stringify(
        summary,
      )}`,
    );

    return summary;
  }

  async importByIds(tmdbIds: number[]): Promise<ImportSummary> {
    this.logger.log(
      `Starting targeted TMDB import for ${tmdbIds.length} series`,
    );

    const summary: ImportSummary = {
      discovered: tmdbIds.length,
      mapped: 0,
      imported: 0,
      skipped: 0,
      failed: 0,
      importedSeries: [],
    };

    const details: TmdbSeriesDetailsWithCredits[] = [];

    for (let offset = 0; offset < tmdbIds.length; offset += DETAIL_BATCH_SIZE) {
      const batch = tmdbIds.slice(offset, offset + DETAIL_BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map((id) => this.tmdbClient.fetchSeriesDetailsWithCredits(id)),
      );

      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          details.push(result.value);
          return;
        }

        summary.failed += 1;
        this.logger.warn(
          `Failed to fetch TMDB series ${batch[index]}: ${getErrorMessage(
            result.reason,
          )}`,
        );
      });

      if (offset + DETAIL_BATCH_SIZE < tmdbIds.length) {
        await delay(BATCH_DELAY_MS);
      }
    }

    return this.importDetails(details, summary);
  }

  /**
   * Import a series that has already passed verification (used by the
   * re-verify batch script). Upserts by tmdbId, so it is idempotent.
   */
  async importVerified(
    series: SeriesImportData,
  ): Promise<{ imported: boolean; id: number | null }> {
    try {
      const genreIds = await this.ensureGenres(series.genres);
      const networkIds = await this.ensureNetworks(series.networks);
      const record = await this.upsertSeries(series, genreIds, networkIds);

      await this.creditsService.upsertCreditsForSeries(
        record.id,
        series.credits,
      );

      return { imported: true, id: record.id };
    } catch (error) {
      this.logger.error(
        `Failed to import TMDB series ${series.tmdbId}: ${getErrorMessage(
          error,
        )}`,
      );

      return { imported: false, id: null };
    }
  }

  private async importDiscovered(
    discovered: TmdbDiscoverItem[],
    options: ImportDiscoveredOptions = {},
  ): Promise<ImportSummary> {
    const summary: ImportSummary = {
      discovered: discovered.length,
      mapped: 0,
      imported: 0,
      skipped: 0,
      failed: 0,
      importedSeries: [],
      mappingSkipped: 0,
      reviewListed: 0,
    };

    const details = await this.fetchDetails(discovered, summary, options);

    return this.importDetails(details, summary, options);
  }

  private async importDetails(
    details: TmdbSeriesDetailsWithCredits[],
    summary: ImportSummary,
    options: ImportDiscoveredOptions = {},
  ): Promise<ImportSummary> {
    const mapped: SeriesImportData[] = [];
    const onProgress = options.onProgress;
    const quiet = options.quiet ?? false;
    let done = 0;
    const total = details.length;

    for (const detail of details) {
      const result = mapTmdbSeries(detail);

      if (!result.ok) {
        summary.skipped += 1;
        summary.mappingSkipped = (summary.mappingSkipped ?? 0) + 1;
        done += 1;
        onProgress?.({
          done,
          total,
          name: detail.name,
          outcome: 'skipped',
        });

        if (!quiet) {
          this.logger.warn(
            `Skipping TMDB series ${result.tmdbId}: ${result.reason}`,
          );
        }

        continue;
      }

      mapped.push(result.data);
    }

    summary.mapped = mapped.length;

    // One IMDb dataset stream for the whole batch: IMDb is the third
    // verification source (any 2 of TMDB / TVmaze / IMDb must agree the
    // show finished). A missing dataset means no IMDb vote — the
    // TVmaze-only rule still applies.
    const endYears = await this.loadImdbEndYears(mapped);

    const verified: SeriesImportData[] = [];

    for (const series of mapped) {
      const imdbId = series.externalIds?.imdbId ?? null;
      const verification = await this.verificationService.verify(series, {
        imdbEndYear: imdbId ? (endYears.get(imdbId) ?? null) : null,
      });

      if (!verification.ok) {
        summary.skipped += 1;
        summary.reviewListed = (summary.reviewListed ?? 0) + 1;
        done += 1;
        onProgress?.({
          done,
          total,
          name: series.title,
          outcome: 'review',
        });

        if (!quiet) {
          this.logger.warn(
            `Skipping TMDB series ${series.tmdbId}: verification failed (${verification.issues
              .map((issue) => issue.field)
              .join(', ')})`,
          );
        }

        continue;
      }

      verified.push(series);
    }

    if (!quiet) {
      this.logger.log(
        `Verified ${verified.length} of ${mapped.length} mapped series`,
      );
    }

    const genreIds = await this.ensureGenres(
      verified.flatMap((series) => series.genres),
    );
    const networkIds = await this.ensureNetworks(
      verified.flatMap((series) => series.networks),
    );

    for (const series of verified) {
      try {
        const record = await this.upsertSeries(series, genreIds, networkIds);
        await this.creditsService.upsertCreditsForSeries(
          record.id,
          series.credits,
        );
        summary.imported += 1;
        (summary.importedSeries ??= []).push({
          tmdbId: series.tmdbId,
          name: series.title,
        });
        done += 1;
        onProgress?.({
          done,
          total,
          name: series.title,
          outcome: 'imported',
        });
      } catch (error) {
        summary.failed += 1;
        done += 1;
        onProgress?.({
          done,
          total,
          name: series.title,
          outcome: 'failed',
        });
        this.logger.error(
          `Failed to import TMDB series ${series.tmdbId}: ${getErrorMessage(
            error,
          )}`,
        );
      }
    }

    if (!quiet) {
      this.logger.log(`TMDB import complete: ${JSON.stringify(summary)}`);
    }

    return summary;
  }

  /**
   * Batch-loads IMDb end years for a whole import batch with ONE dataset
   * stream — never per series. Returns an empty map when no series has an
   * IMDb id, when the dataset file is not cached (it is never downloaded
   * from an import run), or when the stream fails.
   */
  private async loadImdbEndYears(
    series: SeriesImportData[],
  ): Promise<Map<string, number | null>> {
    const imdbIds = new Set<string>();

    for (const item of series) {
      const imdbId = item.externalIds?.imdbId;

      if (imdbId) {
        imdbIds.add(imdbId);
      }
    }

    if (imdbIds.size === 0) {
      return new Map();
    }

    if (!(await this.imdbDatasets.hasCachedDataset())) {
      this.logger.warn(
        'IMDb dataset not cached — continuing without the IMDb vote',
      );
      return new Map();
    }

    try {
      return await this.imdbDatasets.loadEndYears(imdbIds);
    } catch (error) {
      this.logger.warn(
        `IMDb dataset unavailable: ${getErrorMessage(error)} — continuing without the IMDb vote`,
      );
      return new Map();
    }
  }

  private async fetchDetails(
    items: TmdbDiscoverItem[],
    summary: ImportSummary,
    options: ImportDiscoveredOptions = {},
  ): Promise<TmdbSeriesDetailsWithCredits[]> {
    const details: TmdbSeriesDetailsWithCredits[] = [];

    for (let offset = 0; offset < items.length; offset += DETAIL_BATCH_SIZE) {
      const batch = items.slice(offset, offset + DETAIL_BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map((item) =>
          this.tmdbClient.fetchSeriesDetailsWithCredits(item.id),
        ),
      );

      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          details.push(result.value);
          return;
        }

        summary.failed += 1;

        if (!options.quiet) {
          this.logger.warn(
            `Failed to fetch TMDB series ${batch[index].id}: ${getErrorMessage(
              result.reason,
            )}`,
          );
        }
      });

      if (offset + DETAIL_BATCH_SIZE < items.length) {
        await delay(BATCH_DELAY_MS);
      }
    }

    return details;
  }

  private async ensureGenres(
    genres: ImportGenre[],
  ): Promise<Map<string, number>> {
    const unique = new Map<string, ImportGenre>();

    for (const genre of genres) {
      unique.set(genre.name, genre);
    }

    const ids = new Map<string, number>();

    for (const genre of unique.values()) {
      const row = await this.prisma.genre.upsert({
        where: { name: genre.name },
        update: { slug: genre.slug },
        create: { name: genre.name, slug: genre.slug },
      });
      ids.set(genre.name, row.id);
    }

    return ids;
  }

  private async ensureNetworks(
    networks: ImportNetwork[],
  ): Promise<Map<number, number>> {
    const unique = new Map<number, ImportNetwork>();

    for (const network of networks) {
      unique.set(network.tmdbId, network);
    }

    const ids = new Map<number, number>();

    for (const network of unique.values()) {
      const id = await this.ensureNetwork(network);
      ids.set(network.tmdbId, id);
    }

    return ids;
  }

  private async ensureNetwork(network: ImportNetwork): Promise<number> {
    const byName = await this.prisma.network.findUnique({
      where: { name: network.name },
    });

    if (byName) {
      const slug = await this.uniqueNetworkSlug(network.slug, byName.tmdbId);

      if (byName.slug !== slug || byName.logoPath !== network.logoPath) {
        await this.prisma.network.update({
          where: { id: byName.id },
          data: {
            slug,
            logoPath: network.logoPath,
          },
        });
      }

      return byName.id;
    }

    const slug = await this.uniqueNetworkSlug(network.slug, network.tmdbId);
    const byTmdbId = await this.prisma.network.findUnique({
      where: { tmdbId: network.tmdbId },
    });

    if (byTmdbId) {
      const updated = await this.prisma.network.update({
        where: { id: byTmdbId.id },
        data: {
          name: network.name,
          slug,
          logoPath: network.logoPath,
        },
      });

      return updated.id;
    }

    const created = await this.prisma.network.create({
      data: {
        tmdbId: network.tmdbId,
        name: network.name,
        slug,
        logoPath: network.logoPath,
      },
    });

    return created.id;
  }

  private async uniqueNetworkSlug(
    base: string,
    tmdbId: number,
  ): Promise<string> {
    let candidate = base;
    let attempt = 0;

    while (true) {
      const existing = await this.prisma.network.findUnique({
        where: { slug: candidate },
        select: { tmdbId: true },
      });

      if (!existing || existing.tmdbId === tmdbId) {
        return candidate;
      }

      attempt += 1;
      candidate =
        attempt === 1 ? `${base}-${tmdbId}` : `${base}-${tmdbId}-${attempt}`;
    }
  }

  private async upsertSeries(
    series: SeriesImportData,
    genreIds: Map<string, number>,
    networkIds: Map<number, number>,
  ): Promise<{ id: number }> {
    const genres = series.genres.map((genre) => {
      const id = genreIds.get(genre.name);

      if (!id) {
        throw new Error(`Genre was not persisted: ${genre.name}`);
      }

      return { id };
    });

    const networks = series.networks.map((network) => {
      const id = networkIds.get(network.tmdbId);

      if (!id) {
        throw new Error(`Network was not persisted: ${network.name}`);
      }

      return { id };
    });

    const seasons = series.seasons.map((season) => ({
      seasonNumber: season.seasonNumber,
      episodeCount: season.episodeCount,
      airDate: season.airDate,
      posterPath: season.posterPath,
    }));
    const seasonsCreate = seasons.length > 0 ? { create: seasons } : {};

    const data = {
      title: series.title,
      originalTitle: series.originalTitle,
      originalLanguage: series.originalLanguage,
      originCountry: series.originCountry,
      persianTitle: series.persianTitle,
      overview: series.overview,
      overviewFa: series.overviewFa,
      type: series.type,
      status: series.status,
      firstAirYear: series.firstAirYear,
      lastAirYear: series.lastAirYear,
      seasonCount: series.seasonCount,
      episodeCount: series.episodeCount,
      episodeRuntime: series.episodeRuntime,
      voteAverage: series.voteAverage,
      voteCount: series.voteCount,
      posterPath: series.posterPath,
      backdropPath: series.backdropPath,
      trailerSite: series.trailer?.site ?? null,
      trailerKey: series.trailer?.key ?? null,
      trailerType: series.trailer?.type ?? null,
    };

    const record = await this.prisma.series.upsert({
      where: { tmdbId: series.tmdbId },
      create: {
        tmdbId: series.tmdbId,
        ...data,
        genres: { connect: genres },
        networks: { connect: networks },
        seasons: seasonsCreate,
      },
      update: {
        ...data,
        genres: { set: genres },
        networks: { set: networks },
        seasons: {
          deleteMany: {},
          ...seasonsCreate,
        },
      },
    });

    return record;
  }

  private getImportLimit(): number {
    const configured = Number(
      this.configService.get<string>('TMDB_IMPORT_LIMIT') ??
        DEFAULT_IMPORT_LIMIT,
    );

    if (!Number.isFinite(configured) || configured <= 0) {
      return DEFAULT_IMPORT_LIMIT;
    }

    return Math.min(Math.floor(configured), MAX_IMPORT_LIMIT);
  }

  private getRatingImportLimit(): number {
    const configured = Number(
      this.configService.get<string>('TMDB_RATING_IMPORT_LIMIT') ??
        DEFAULT_RATING_IMPORT_LIMIT,
    );

    if (!Number.isFinite(configured) || configured <= 0) {
      return DEFAULT_RATING_IMPORT_LIMIT;
    }

    return Math.min(Math.floor(configured), MAX_RATING_IMPORT_LIMIT);
  }
}
