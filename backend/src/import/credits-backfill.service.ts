import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreditsService } from './credits.service';
import { mapTmdbCredits } from './import.mapper';
import { TmdbClient } from './tmdb.client';

const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 500;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

@Injectable()
export class CreditsBackfillService {
  private readonly logger = new Logger(CreditsBackfillService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tmdbClient: TmdbClient,
    private readonly creditsService: CreditsService,
  ) {}

  async backfill(): Promise<{
    processed: number;
    updated: number;
    failed: number;
  }> {
    const series = await this.prisma.series.findMany({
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
      failed: 0,
    };

    for (let offset = 0; offset < series.length; offset += BATCH_SIZE) {
      const batch = series.slice(offset, offset + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(async (item) => {
          const details = await this.tmdbClient.fetchSeriesDetailsWithCredits(
            item.tmdbId,
          );
          const credits = mapTmdbCredits(details);

          await this.creditsService.upsertCreditsForSeries(item.id, credits);

          return credits.length;
        }),
      );

      for (const result of results) {
        summary.processed += 1;

        if (result.status === 'fulfilled') {
          summary.updated += result.value;
        } else {
          summary.failed += 1;
        }
      }

      if (offset + BATCH_SIZE < series.length) {
        await delay(BATCH_DELAY_MS);
      }
    }

    this.logger.log(
      `Credits backfill complete: ${JSON.stringify({
        series: summary.processed,
        credits: summary.updated,
        failed: summary.failed,
      })}`,
    );

    return summary;
  }
}
