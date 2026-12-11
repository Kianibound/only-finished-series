import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../database/prisma.service';
import { ImagesService } from './images.service';
import type { ImageFormat, ImagePreset } from './images.types';

interface WarmupJob {
  preset: ImagePreset;
  fileName: string;
  format: ImageFormat;
}

const WARMUP_CONCURRENCY = 3;
const FORMATS: ImageFormat[] = ['avif', 'webp'];

/**
 * Bounded startup cache warm-up for the images a first home-page view
 * needs most: featured backdrops (hero + washes) and the most popular
 * poster cards, in both negotiated formats. At most 116 variants:
 * 5 backdrops + 5 washes + 48 posters, ×2 formats.
 *
 * Warm-up runs in the background at low concurrency, skips anything
 * already disk-cached, ignores failures (the request path serves a
 * placeholder and retries), and obeys the same storage cap/eviction
 * as normal traffic. Disable with IMAGE_WARMUP=false.
 */
@Injectable()
export class ImageWarmupService implements OnModuleInit {
  private readonly logger = new Logger(ImageWarmupService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly imagesService: ImagesService,
  ) {}

  onModuleInit(): void {
    if (this.configService.get<string>('IMAGE_WARMUP') === 'false') {
      this.logger.log('Image cache warm-up disabled (IMAGE_WARMUP=false)');
      return;
    }
    void this.warmUp();
  }

  private async warmUp(): Promise<void> {
    try {
      const [featured, popular] = await Promise.all([
        this.prisma.series.findMany({
          where: {
            hidden: false,
            backdropPath: { not: null },
            voteCount: { gte: 500 },
          },
          orderBy: [{ voteAverage: 'desc' }, { voteCount: 'desc' }],
          take: 5,
          select: { backdropPath: true },
        }),
        this.prisma.series.findMany({
          where: { hidden: false, posterPath: { not: null } },
          orderBy: [{ voteCount: 'desc' }, { voteAverage: 'desc' }],
          take: 48,
          select: { posterPath: true },
        }),
      ]);

      const jobs = new Map<string, WarmupJob>();
      const add = (preset: ImagePreset, path: string | null) => {
        if (!path) {
          return;
        }
        const fileName = path.replace(/^\//, '');
        for (const format of FORMATS) {
          jobs.set(`${preset}/${fileName}.${format}`, {
            preset,
            fileName,
            format,
          });
        }
      };
      for (const series of featured) {
        add('backdrop', series.backdropPath);
        add('wash', series.backdropPath);
      }
      for (const series of popular) {
        add('poster-card', series.posterPath);
      }

      const queue = [...jobs.values()];
      let ready = 0;
      let placeholders = 0;
      const workers = Array.from(
        { length: Math.min(WARMUP_CONCURRENCY, queue.length) },
        async () => {
          for (;;) {
            const job = queue.shift();
            if (!job) {
              return;
            }
            try {
              const image = await this.imagesService.getImage(
                job.preset,
                job.fileName,
                job.format,
              );
              if (image.placeholder) {
                placeholders += 1;
              } else {
                ready += 1;
              }
            } catch {
              placeholders += 1;
            }
          }
        },
      );
      await Promise.all(workers);
      this.logger.log(
        `Image cache warm-up done: ${ready} ready, ${placeholders} placeholder/failed, ${jobs.size} total variants`,
      );
    } catch (error) {
      this.logger.warn(
        `Image cache warm-up skipped: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
