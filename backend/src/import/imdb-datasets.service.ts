import { createReadStream, createWriteStream } from 'node:fs';
import { access, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createGunzip } from 'node:zlib';
import { Injectable, Logger } from '@nestjs/common';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createInterface } from 'node:readline';

const DATASET_URL = 'https://datasets.imdbws.com/title.basics.tsv.gz';
const DOWNLOAD_TIMEOUT_MS = 15 * 60 * 1000;
const SERIES_TYPES = new Set(['tvSeries', 'tvMiniSeries']);

/**
 * Streams the free IMDb `title.basics.tsv.gz` dataset (no API key) and keeps
 * only the end years for the requested IMDb ids. Used as an offline
 * tiebreaker when TMDB says a show is finished but TVmaze still says running.
 */
@Injectable()
export class ImdbDatasetsService {
  private readonly logger = new Logger(ImdbDatasetsService.name);
  private readonly cachePath = join(
    process.cwd(),
    'data',
    'imdb-title.basics.tsv.gz',
  );

  async loadEndYears(
    imdbIds: Set<string>,
  ): Promise<Map<string, number | null>> {
    const result = new Map<string, number | null>();

    if (imdbIds.size === 0) {
      return result;
    }

    await this.ensureDataset();

    const stream = createReadStream(this.cachePath).pipe(createGunzip());
    const lines = createInterface({ input: stream, crlfDelay: Infinity });
    let header = true;

    for await (const line of lines) {
      if (header) {
        header = false;
        continue;
      }

      const separator = line.indexOf('\t');

      if (separator === -1) {
        continue;
      }

      const tconst = line.slice(0, separator);

      if (!imdbIds.has(tconst)) {
        continue;
      }

      const columns = line.split('\t');
      const titleType = columns[1];

      if (!SERIES_TYPES.has(titleType)) {
        continue;
      }

      const endYear = columns[6];
      result.set(
        tconst,
        endYear && endYear !== '\\N' ? Number(endYear.slice(0, 4)) : null,
      );
    }

    this.logger.log(
      `IMDb end years loaded for ${result.size} of ${imdbIds.size} ids`,
    );

    return result;
  }

  private async ensureDataset(): Promise<void> {
    try {
      await access(this.cachePath);
      return;
    } catch {
      // Cache miss — download once below.
    }

    this.logger.log(
      'Downloading IMDb title.basics dataset (one-off, ~200 MB)...',
    );

    const response = await fetch(DATASET_URL, {
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });

    if (!response.ok || !response.body) {
      throw new Error(
        `IMDb dataset download failed: ${response.status} ${response.statusText}`,
      );
    }

    await mkdir(dirname(this.cachePath), { recursive: true });
    await pipeline(
      Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),
      createWriteStream(this.cachePath),
    );

    this.logger.log(`IMDb dataset cached at ${this.cachePath}`);
  }
}
