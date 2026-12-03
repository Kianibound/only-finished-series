import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { mapEpisodeRuntime } from './import.mapper';
import { TmdbClient } from './tmdb.client';

const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 500;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

@Injectable()
export class RuntimeBackfillService {
  private readonly logger = new Logger(RuntimeBackfillService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tmdbClient: TmdbClient,
  ) {}

  async backfill(): Promise<{
    processed: number;
    updated: number;
    skipped: number;
    failed: number;
  }> {
    const series = await this.prisma.series.findMany({
      where: { episodeRuntime: null },
      select: {
        id: true,
        tmdbId: true,
      },
      orderBy: {
        id: 'asc',
      },
    });

    const summary = {
      processed: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
    };

    for (let offset = 0; offset < series.length; offset += BATCH_SIZE) {
      const batch = series.slice(offset, offset + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(async (item) => {
          const details = await this.tmdbClient.fetchSeriesDetails(item.tmdbId);
          const episodeRuntime = mapEpisodeRuntime(details.episode_run_time);

          if (episodeRuntime === null) {
            return 'skipped' as const;
          }

          await this.prisma.series.update({
            where: { id: item.id },
            data: { episodeRuntime },
          });

          return 'updated' as const;
        }),
      );

      for (const result of results) {
        summary.processed += 1;

        if (result.status === 'rejected') {
          summary.failed += 1;
        } else if (result.value === 'updated') {
          summary.updated += 1;
        } else {
          summary.skipped += 1;
        }
      }

      if (offset + BATCH_SIZE < series.length) {
        await delay(BATCH_DELAY_MS);
      }
    }

    this.logger.log(`Runtime backfill complete: ${JSON.stringify(summary)}`);

    return summary;
  }
}
