import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PrismaService } from '../database/prisma.service';
import { resolveCheckpointPath, writeCheckpoint } from './import-checkpoint';
import { ImportService } from './import.service';
import { ImportVerificationService } from './import.verification.service';
import { mapTmdbSeries } from './import.mapper';
import { isTmdbStopError, TmdbClient } from './tmdb.client';

export const TOP_NETWORK_SLUGS = [
  'netflix',
  'hbo',
  'disney',
  'apple-tv',
  'prime-video',
  'bbc-one',
  'amc',
  'fx',
  'showtime',
  'hulu',
] as const;

export type TopNetworkSlug = (typeof TOP_NETWORK_SLUGS)[number];

const DATA_DIR = join(process.cwd(), 'data');
const STATE_PATH = join(DATA_DIR, 'networks-reverify-state.json');
const DETAIL_BATCH_SIZE = 3;
const DETAIL_BATCH_DELAY_MS = 150;
const DB_CHUNK_SIZE = 500;
const DB_CHUNK_DELAY_MS = 50;
const STATUS_ENDED = 3;
const STATUS_CANCELED = 4;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isoDay(now: Date): string {
  // Report filenames use the Tehran calendar date, matching the site's
  // puzzle/day-boundary convention.
  return new Date(now.getTime() + 3.5 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

export interface NetworksReverifyOptions {
  networks?: string[];
  now?: Date;
}

export interface NetworkCoverage {
  slug: string;
  name: string;
  tmdbId: number | null;
  discoveredEnded: number;
  discoveredCanceled: number;
  discovered: number;
  inDb: number;
  imported: number;
  inReview: number;
  skipped: number;
  skippedReasons: Record<string, number>;
  reconciled: boolean;
  finishedAt: string;
  error?: string;
}

export interface NetworksReverifyState {
  updatedAt: string;
  probe?: { checked: number; statuses: string[] };
  networks: Record<string, NetworkCoverage>;
}

export interface NetworksReverifySummary {
  reportPath: string;
  complete: boolean;
  networks: NetworkCoverage[];
  totals: {
    discovered: number;
    inDb: number;
    imported: number;
    inReview: number;
    skipped: number;
    reconciled: boolean;
  };
}

@Injectable()
export class NetworksReverifyService {
  private readonly logger = new Logger(NetworksReverifyService.name);
  private readonly checkpointPath: string | null;

  constructor(
    private readonly tmdbClient: TmdbClient,
    private readonly prisma: PrismaService,
    private readonly importService: ImportService,
    private readonly verificationService: ImportVerificationService,
    configService: ConfigService,
  ) {
    this.checkpointPath = resolveCheckpointPath(
      configService.get<string>('IMPORT_CHECKPOINT_PATH'),
    );
  }

  async run(
    options: NetworksReverifyOptions = {},
  ): Promise<NetworksReverifySummary> {
    const now = options.now ?? new Date();
    const reportPath = join(DATA_DIR, `networks-reverify-${isoDay(now)}.md`);
    const requested = options.networks?.length
      ? new Set(options.networks)
      : null;
    const state = await this.loadState();

    const probe = await this.importService.probeCanceledStatusValue();

    if (!probe.ok) {
      throw new Error(
        `with_status=4 probe failed: ${JSON.stringify(probe.statuses)}`,
      );
    }

    state.probe = { checked: probe.checked, statuses: probe.statuses };

    for (const slug of TOP_NETWORK_SLUGS) {
      if (requested && !requested.has(slug)) {
        continue;
      }

      if (!requested && state.networks[slug]) {
        this.logger.log(`Skipping ${slug}: already completed in state file`);
        continue;
      }

      this.logger.log(`Starting network coverage: ${slug}`);
      const coverage = await this.processNetwork(slug);
      state.networks[slug] = coverage;
      state.updatedAt = new Date().toISOString();

      await this.writeState(state);
      await this.writeReport(reportPath, state, now);

      this.logger.log(
        `Finished ${slug}: discovered=${coverage.discovered} ` +
          `inDb=${coverage.inDb} imported=${coverage.imported} ` +
          `inReview=${coverage.inReview} skipped=${coverage.skipped} ` +
          `reconciled=${coverage.reconciled}`,
      );
    }

    state.updatedAt = new Date().toISOString();
    await this.writeState(state);
    await this.writeReport(reportPath, state, now);

    const networks = TOP_NETWORK_SLUGS.map(
      (slug) => state.networks[slug],
    ).filter((coverage): coverage is NetworkCoverage => Boolean(coverage));
    const totals = networks.reduce(
      (accumulator, coverage) => ({
        discovered: accumulator.discovered + coverage.discovered,
        inDb: accumulator.inDb + coverage.inDb,
        imported: accumulator.imported + coverage.imported,
        inReview: accumulator.inReview + coverage.inReview,
        skipped: accumulator.skipped + coverage.skipped,
        reconciled: accumulator.reconciled && coverage.reconciled,
      }),
      {
        discovered: 0,
        inDb: 0,
        imported: 0,
        inReview: 0,
        skipped: 0,
        reconciled: true,
      },
    );

    return {
      reportPath,
      complete: networks.length === TOP_NETWORK_SLUGS.length,
      networks,
      totals,
    };
  }

  private async processNetwork(slug: string): Promise<NetworkCoverage> {
    const network = await this.prisma.network.findUnique({
      where: { slug },
      select: { name: true, tmdbId: true },
    });

    if (!network) {
      return {
        slug,
        name: slug,
        tmdbId: null,
        discoveredEnded: 0,
        discoveredCanceled: 0,
        discovered: 0,
        inDb: 0,
        imported: 0,
        inReview: 0,
        skipped: 0,
        skippedReasons: {},
        reconciled: true,
        finishedAt: new Date().toISOString(),
        error: 'Network missing from the DB',
      };
    }

    const ended = await this.tmdbClient.fetchSeriesByNetwork(
      network.tmdbId,
      STATUS_ENDED,
    );
    const canceled = await this.tmdbClient.fetchSeriesByNetwork(
      network.tmdbId,
      STATUS_CANCELED,
    );

    const byId = new Map<number, string>();

    for (const item of ended) {
      byId.set(item.id, item.name);
    }

    for (const item of canceled) {
      byId.set(item.id, item.name);
    }

    const discoveredIds = [...byId.keys()];
    const existing = await this.findExistingTmdbIds(discoveredIds);
    const missing = discoveredIds.filter((id) => !existing.has(id));

    const skippedReasons: Record<string, number> = {};
    let imported = 0;
    let inReview = 0;
    const dispositioned = new Set<number>();
    const retryIds: number[] = [];

    for (let offset = 0; offset < missing.length; offset += DETAIL_BATCH_SIZE) {
      const batch = missing.slice(offset, offset + DETAIL_BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map((tmdbId) =>
          this.tmdbClient.fetchSeriesDetailsWithCredits(tmdbId),
        ),
      );

      for (let index = 0; index < results.length; index += 1) {
        const result = results[index];
        const tmdbId = batch[index];

        if (result.status === 'rejected') {
          if (isTmdbStopError(result.reason)) {
            // Clean stop: checkpoint everything without a final
            // disposition and abort WITHOUT marking this network complete
            // in the state file, so a later run redoes it safely (known
            // ids are skipped) or --resume drains the checkpoint.
            const remainingIds = missing.filter((id) => !dispositioned.has(id));
            await writeCheckpoint(this.checkpointPath, {
              context: `networks:${slug}`,
              reason: result.reason.message,
              remainingIds,
              failedIds: [tmdbId, ...retryIds],
            });
            throw result.reason;
          }

          this.bump(skippedReasons, 'fetch-failed');
          retryIds.push(tmdbId);
          continue;
        }

        const mapped = mapTmdbSeries(result.value);

        if (!mapped.ok) {
          this.bump(skippedReasons, `map-${mapped.reason}`);
          dispositioned.add(tmdbId);
          continue;
        }

        const verification = await this.verificationService.verify(mapped.data);

        if (!verification.ok && verification.transient) {
          // TVmaze lookup failed transiently: no review entry was
          // written; queue for --resume instead of counting as review.
          this.bump(skippedReasons, 'tvmaze-transient');
          retryIds.push(tmdbId);
          continue;
        }

        if (!verification.ok) {
          inReview += 1;
          dispositioned.add(tmdbId);
          continue;
        }

        const importResult = await this.importService.importVerified(
          mapped.data,
        );

        if (importResult.imported) {
          imported += 1;
          dispositioned.add(tmdbId);
        } else {
          this.bump(skippedReasons, 'import-failed');
          retryIds.push(tmdbId);
        }
      }

      if (offset + DETAIL_BATCH_SIZE < missing.length) {
        await delay(DETAIL_BATCH_DELAY_MS);
      }
    }

    if (retryIds.length > 0) {
      await writeCheckpoint(this.checkpointPath, {
        context: `networks:${slug}`,
        reason: 'transient failures queued for retry',
        remainingIds: retryIds,
        failedIds: retryIds,
      });
      this.logger.warn(
        `${slug}: ${retryIds.length} series queued in the import ` +
          'checkpoint for --resume',
      );
    }

    const skipped = Object.values(skippedReasons).reduce(
      (sum, count) => sum + count,
      0,
    );
    const discovered = discoveredIds.length;
    const reconciled =
      discovered === existing.size + imported + inReview + skipped;

    return {
      slug,
      name: network.name,
      tmdbId: network.tmdbId,
      discoveredEnded: ended.length,
      discoveredCanceled: canceled.length,
      discovered,
      inDb: existing.size,
      imported,
      inReview,
      skipped,
      skippedReasons,
      reconciled,
      finishedAt: new Date().toISOString(),
    };
  }

  private async findExistingTmdbIds(tmdbIds: number[]): Promise<Set<number>> {
    const found = new Set<number>();

    for (let offset = 0; offset < tmdbIds.length; offset += DB_CHUNK_SIZE) {
      const chunk = tmdbIds.slice(offset, offset + DB_CHUNK_SIZE);
      const rows = await this.prisma.series.findMany({
        where: { tmdbId: { in: chunk } },
        select: { tmdbId: true },
      });

      for (const row of rows) {
        found.add(row.tmdbId);
      }

      if (offset + DB_CHUNK_SIZE < tmdbIds.length) {
        await delay(DB_CHUNK_DELAY_MS);
      }
    }

    return found;
  }

  private bump(reasons: Record<string, number>, reason: string): void {
    reasons[reason] = (reasons[reason] ?? 0) + 1;
  }

  private async loadState(): Promise<NetworksReverifyState> {
    try {
      const raw = await readFile(STATE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as NetworksReverifyState;

      if (parsed && typeof parsed === 'object' && parsed.networks) {
        return parsed;
      }
    } catch {
      // Missing or invalid state starts a fresh run.
    }

    return { updatedAt: new Date().toISOString(), networks: {} };
  }

  private async writeState(state: NetworksReverifyState): Promise<void> {
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(STATE_PATH, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  }

  private async writeReport(
    reportPath: string,
    state: NetworksReverifyState,
    now: Date,
  ): Promise<void> {
    const lines: string[] = [
      '# Top-10 networks coverage re-verify',
      '',
      `- Run: ${now.toISOString()}`,
      `- Networks: ${TOP_NETWORK_SLUGS.length} (ticket 44 top 10)`,
      `- Statuses: Ended (3) + Canceled (4)`,
      `- Reconcile rule: discovered = in DB + newly imported + in review + skipped`,
    ];

    if (state.probe) {
      lines.push(
        `- with_status=4 probe: checked=${state.probe.checked} statuses=${JSON.stringify(
          state.probe.statuses,
        )}`,
      );
    }

    lines.push(
      '',
      '| Network | TMDB | Ended | Canceled | Discovered | In DB | Imported | In review | Skipped | Reconcile |',
      '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
    );

    let discovered = 0;
    let inDb = 0;
    let imported = 0;
    let inReview = 0;
    let skipped = 0;
    let allReconciled = true;

    for (const slug of TOP_NETWORK_SLUGS) {
      const coverage = state.networks[slug];

      if (!coverage) {
        lines.push(`| ${slug} | - | - | - | - | - | - | - | - | pending |`);
        continue;
      }

      discovered += coverage.discovered;
      inDb += coverage.inDb;
      imported += coverage.imported;
      inReview += coverage.inReview;
      skipped += coverage.skipped;
      allReconciled = allReconciled && coverage.reconciled;

      lines.push(
        `| ${coverage.name} | ${coverage.tmdbId ?? '—'} | ` +
          `${coverage.discoveredEnded} | ${coverage.discoveredCanceled} | ` +
          `${coverage.discovered} | ${coverage.inDb} | ${coverage.imported} | ` +
          `${coverage.inReview} | ${coverage.skipped} | ` +
          `${coverage.reconciled ? 'OK' : 'MISMATCH'} |`,
      );
    }

    const complete = TOP_NETWORK_SLUGS.every(
      (slug) => state.networks[slug] !== undefined,
    );

    lines.push(
      `| **Total** | | | | ${discovered} | ${inDb} | ${imported} | ${inReview} | ${skipped} | ${
        allReconciled ? (complete ? 'OK' : 'OK (partial)') : 'MISMATCH'
      } |`,
    );

    const processed = TOP_NETWORK_SLUGS.map(
      (slug) => state.networks[slug],
    ).filter((coverage): coverage is NetworkCoverage => Boolean(coverage));
    const pending = TOP_NETWORK_SLUGS.filter((slug) => !state.networks[slug]);

    lines.push('', '## Skipped reasons');

    if (processed.every((coverage) => coverage.skipped === 0)) {
      lines.push('- None');
    } else {
      for (const coverage of processed) {
        const reasons = Object.entries(coverage.skippedReasons);

        if (reasons.length > 0) {
          lines.push(
            `- **${coverage.name}**: ${reasons
              .map(([reason, count]) => `${reason}=${count}`)
              .join(', ')}`,
          );
        }
      }
    }

    for (const coverage of processed) {
      if (coverage.error) {
        lines.push(`- **${coverage.name} error**: ${coverage.error}`);
      }
    }

    if (pending.length > 0) {
      lines.push('', `## Pending networks`, '', pending.join(', '));
    }

    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(reportPath, `${lines.join('\n')}\n`, 'utf8');
  }
}
