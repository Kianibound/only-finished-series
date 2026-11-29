import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { pickOfficialTrailer } from './import.mapper';
import { TmdbClient } from './tmdb.client';

const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 500;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export interface TrailerBackfillSummary {
  processed: number;
  withTrailer: number;
  withoutTrailer: number;
  failed: number;
}

@Injectable()
export class TrailerBackfillService {
  private readonly logger = new Logger(TrailerBackfillService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tmdbClient: TmdbClient,
  ) {}

  async backfill(): Promise<TrailerBackfillSummary> {
    const series = await this.prisma.series.findMany({
      select: {
        id: true,
        tmdbId: true,
      },
      orderBy: {
        id: 'asc',
      },
    });

    const summary: TrailerBackfillSummary = {
      processed: 0,
      withTrailer: 0,
      withoutTrailer: 0,
      failed: 0,
    };

    for (let offset = 0; offset < series.length; offset += BATCH_SIZE) {
      const batch = series.slice(offset, offset + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(async (item) => {
          const videos = await this.tmdbClient.fetchSeriesVideos(item.tmdbId);
          const trailer = pickOfficialTrailer(videos.results);

          await this.prisma.series.update({
            where: { id: item.id },
            data: {
              trailerSite: trailer?.site ?? null,
              trailerKey: trailer?.key ?? null,
              trailerType: trailer?.type ?? null,
            },
          });

          return trailer !== null;
        }),
      );

      for (const result of results) {
        summary.processed += 1;

        if (result.status === 'fulfilled') {
          if (result.value) {
            summary.withTrailer += 1;
          } else {
            summary.withoutTrailer += 1;
          }
        } else {
          summary.failed += 1;
        }
      }

      if (offset + BATCH_SIZE < series.length) {
        await delay(BATCH_DELAY_MS);
      }
    }

    this.logger.log(`Trailer backfill complete: ${JSON.stringify(summary)}`);

    return summary;
  }
}
