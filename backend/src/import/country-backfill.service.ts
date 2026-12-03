import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { TmdbClient } from './tmdb.client';

const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 500;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

@Injectable()
export class CountryBackfillService {
  private readonly logger = new Logger(CountryBackfillService.name);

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
      where: { originCountry: null },
      select: { id: true, tmdbId: true },
      orderBy: { id: 'asc' },
    });

    const summary = { processed: 0, updated: 0, skipped: 0, failed: 0 };

    for (let offset = 0; offset < series.length; offset += BATCH_SIZE) {
      const batch = series.slice(offset, offset + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(async (item) => {
          const details = await this.tmdbClient.fetchSeriesDetails(item.tmdbId);
          const country = details.origin_country?.[0]?.trim() || null;

          if (!country) {
            return 'skipped' as const;
          }

          await this.prisma.series.update({
            where: { id: item.id },
            data: { originCountry: country },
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

    this.logger.log(`Country backfill complete: ${JSON.stringify(summary)}`);

    return summary;
  }
}
