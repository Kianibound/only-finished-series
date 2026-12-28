import { createReadStream, createWriteStream } from 'node:fs';
import { access, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createGunzip } from 'node:zlib';
import { Injectable, Logger } from '@nestjs/common';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createInterface } from 'node:readline';

const DATASET_BASE_URL = 'https://datasets.imdbws.com';
const DOWNLOAD_TIMEOUT_MS = 15 * 60 * 1000;
const SERIES_TYPES = new Set(['tvSeries', 'tvMiniSeries']);

/**
 * The three IMDb dataset files this service can read (free, no key,
 * refreshed daily by IMDb). Each is cached under backend/data/:
 * - title.basics:  tconst, titleType, ..., startYear, endYear, ...
 *   (finished-verification end years; the original use)
 * - title.ratings: tconst, averageRating, numVotes
 *   (series rating for the worth score + per-episode ratings)
 * - title.episode: tconst, parentTconst, seasonNumber, episodeNumber
 *   (maps each episode to its series/season/episode; joined to
 *   title.ratings on the episode tconst for the episode chart)
 */
export type ImdbDatasetKind = 'basics' | 'ratings' | 'episode';

const DATASET_FILES: Record<
  ImdbDatasetKind,
  { remoteName: string; cacheName: string }
> = {
  basics: {
    remoteName: 'title.basics.tsv.gz',
    cacheName: 'imdb-title.basics.tsv.gz',
  },
  ratings: {
    remoteName: 'title.ratings.tsv.gz',
    cacheName: 'imdb-title.ratings.tsv.gz',
  },
  episode: {
    remoteName: 'title.episode.tsv.gz',
    cacheName: 'imdb-title.episode.tsv.gz',
  },
};

export interface ImdbRating {
  rating: number;
  votes: number;
}

export interface ImdbEpisodeRating {
  seasonNumber: number;
  episodeNumber: number;
  rating: number;
  votes: number;
}

interface ImdbEpisodeRef {
  parentTconst: string;
  seasonNumber: number;
  episodeNumber: number;
}

/** Parse one title.ratings line; null for header/malformed rows. */
export function parseImdbRatingLine(
  line: string,
): { tconst: string; rating: ImdbRating } | null {
  const columns = line.split('\t');

  if (columns.length < 3 || columns[0] === 'tconst') {
    return null;
  }

  const rating = Number(columns[1]);
  const votes = Number(columns[2]);

  if (
    !columns[0] ||
    !Number.isFinite(rating) ||
    rating <= 0 ||
    rating > 10 ||
    !Number.isInteger(votes) ||
    votes <= 0
  ) {
    return null;
  }

  return { tconst: columns[0], rating: { rating, votes } };
}

/**
 * Parse one title.episode line; null for header/malformed rows and for
 * season 0 (specials — the site lists regular seasons only, matching
 * the importer, which drops season 0). \N season/episode rows (IMDb
 * does not know the numbering) are skipped, never guessed.
 */
export function parseImdbEpisodeLine(
  line: string,
): { tconst: string; episode: ImdbEpisodeRef } | null {
  const columns = line.split('\t');

  if (columns.length < 4 || columns[0] === 'tconst') {
    return null;
  }

  const seasonNumber = Number(columns[2]);
  const episodeNumber = Number(columns[3]);

  if (
    !columns[0] ||
    !columns[1] ||
    columns[1] === '\\N' ||
    !Number.isInteger(seasonNumber) ||
    seasonNumber < 1 ||
    !Number.isInteger(episodeNumber) ||
    episodeNumber < 1
  ) {
    return null;
  }

  return {
    tconst: columns[0],
    episode: {
      parentTconst: columns[1],
      seasonNumber,
      episodeNumber,
    },
  };
}

/**
 * Join episode refs to their ratings, grouped by parent series tconst
 * and sorted by season/episode. Episodes without a rating row are
 * dropped (partial coverage is reported by the caller, never filled).
 * Duplicate season/episode rows keep the one with more votes.
 */
export function joinEpisodeRatings(
  episodes: Map<string, ImdbEpisodeRef>,
  ratings: Map<string, ImdbRating>,
): Map<string, ImdbEpisodeRating[]> {
  const byParent = new Map<string, Map<string, ImdbEpisodeRating>>();

  for (const [tconst, episode] of episodes) {
    const rating = ratings.get(tconst);

    if (!rating) {
      continue;
    }

    let seasonEpisodes = byParent.get(episode.parentTconst);

    if (!seasonEpisodes) {
      seasonEpisodes = new Map();
      byParent.set(episode.parentTconst, seasonEpisodes);
    }

    const key = `${episode.seasonNumber}:${episode.episodeNumber}`;
    const existing = seasonEpisodes.get(key);

    if (!existing || rating.votes > existing.votes) {
      seasonEpisodes.set(key, {
        seasonNumber: episode.seasonNumber,
        episodeNumber: episode.episodeNumber,
        rating: rating.rating,
        votes: rating.votes,
      });
    }
  }

  const result = new Map<string, ImdbEpisodeRating[]>();

  for (const [parentTconst, seasonEpisodes] of byParent) {
    result.set(
      parentTconst,
      [...seasonEpisodes.values()].sort(
        (a, b) =>
          a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber,
      ),
    );
  }

  return result;
}

/**
 * Streams the free IMDb datasets (no API key) and keeps only the rows
 * for the requested IMDb ids.
 *
 * Import/verification paths must check hasCachedDataset() first: a
 * missing file means "no IMDb data this run", never a surprise
 * download inside an import. Only explicit backfill runs call
 * ensureDataset(kind) to download a missing file.
 */
@Injectable()
export class ImdbDatasetsService {
  private readonly logger = new Logger(ImdbDatasetsService.name);

  private cachePath(kind: ImdbDatasetKind): string {
    return join(process.cwd(), 'data', DATASET_FILES[kind].cacheName);
  }

  /**
   * True when the dataset file is already cached locally. Check this
   * before load*() on import paths: load*() downloads the file when it
   * is missing, which must never happen inside a verification or
   * import run.
   */
  async hasCachedDataset(kind: ImdbDatasetKind = 'basics'): Promise<boolean> {
    try {
      await access(this.cachePath(kind));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Download a dataset file if missing (explicit backfill runs only).
   * With force, re-download even when cached (IMDb refreshes the
   * datasets daily; a cached file goes stale).
   */
  async ensureDataset(
    kind: ImdbDatasetKind,
    options: { force?: boolean } = {},
  ): Promise<void> {
    const path = this.cachePath(kind);

    if (!options.force) {
      try {
        await access(path);
        return;
      } catch {
        // Cache miss — download once below.
      }
    }

    const { remoteName } = DATASET_FILES[kind];
    this.logger.log(`Downloading IMDb ${remoteName} dataset (one-off)...`);

    const response = await fetch(`${DATASET_BASE_URL}/${remoteName}`, {
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });

    if (!response.ok || !response.body) {
      throw new Error(
        `IMDb dataset download failed: ${response.status} ${response.statusText}`,
      );
    }

    await mkdir(dirname(path), { recursive: true });
    await pipeline(
      Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),
      createWriteStream(path),
    );

    this.logger.log(`IMDb dataset cached at ${path}`);
  }

  private async *streamLines(kind: ImdbDatasetKind): AsyncGenerator<string> {
    await this.ensureDataset(kind);

    const stream = createReadStream(this.cachePath(kind)).pipe(createGunzip());
    const lines = createInterface({ input: stream, crlfDelay: Infinity });
    let header = true;

    for await (const line of lines) {
      if (header) {
        header = false;
        continue;
      }

      yield line;
    }
  }

  async loadEndYears(
    imdbIds: Set<string>,
  ): Promise<Map<string, number | null>> {
    const result = new Map<string, number | null>();

    if (imdbIds.size === 0) {
      return result;
    }

    for await (const line of this.streamLines('basics')) {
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

  /**
   * Series ratings from title.ratings for the requested IMDb ids.
   * Ids with no rating row are simply absent from the map.
   */
  async loadRatings(imdbIds: Set<string>): Promise<Map<string, ImdbRating>> {
    const result = new Map<string, ImdbRating>();

    if (imdbIds.size === 0) {
      return result;
    }

    for await (const line of this.streamLines('ratings')) {
      const separator = line.indexOf('\t');

      if (separator === -1 || !imdbIds.has(line.slice(0, separator))) {
        continue;
      }

      const parsed = parseImdbRatingLine(line);

      if (parsed) {
        result.set(parsed.tconst, parsed.rating);
      }
    }

    this.logger.log(
      `IMDb ratings loaded for ${result.size} of ${imdbIds.size} ids`,
    );

    return result;
  }

  /**
   * Per-episode ratings for the requested parent series ids: one
   * title.episode stream to find their episodes, then one
   * title.ratings stream for those episode ids, joined in memory.
   * Series with no rated episodes are absent from the map.
   */
  async loadEpisodeRatings(
    parentImdbIds: Set<string>,
  ): Promise<Map<string, ImdbEpisodeRating[]>> {
    if (parentImdbIds.size === 0) {
      return new Map();
    }

    const episodes = new Map<string, ImdbEpisodeRef>();

    for await (const line of this.streamLines('episode')) {
      const parsed = parseImdbEpisodeLine(line);

      if (parsed && parentImdbIds.has(parsed.episode.parentTconst)) {
        episodes.set(parsed.tconst, parsed.episode);
      }
    }

    const ratings = await this.loadRatings(new Set(episodes.keys()));
    const result = joinEpisodeRatings(episodes, ratings);
    const ratedEpisodes = [...result.values()].reduce(
      (sum, list) => sum + list.length,
      0,
    );

    this.logger.log(
      `IMDb episode ratings loaded: ${ratedEpisodes} episodes for ` +
        `${result.size} of ${parentImdbIds.size} series`,
    );

    return result;
  }
}
