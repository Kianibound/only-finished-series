import { Logger } from '@nestjs/common';
import { recomputeSeriesWorthScore } from '../worth-score/worth-score';
import type { ImdbDatasetsService } from './imdb-datasets.service';

const logger = new Logger('ImdbRatingsWriter');
const EPISODE_CREATE_CHUNK = 500;

export interface ImdbRatingsTarget {
  id: number;
  imdbId: string | null;
}

export interface ImdbRatingsApplyResult {
  /** Targets that had an IMDb id to look up. */
  withImdbId: number;
  /** Targets whose IMDb series rating was stored. */
  withRating: number;
  /** Targets that received at least one episode rating. */
  withEpisodes: number;
  /** Episode rating rows written. */
  episodeRows: number;
  /** Whether the title.ratings file was available. */
  ratingsDataset: boolean;
  /** Whether the title.episode file was available. */
  episodeDataset: boolean;
}

/** Minimal Prisma surface used here (see WorthScorePrisma). */
export interface ImdbRatingsPrisma {
  series: {
    findUnique(args: {
      where: { id: number };
      select: {
        imdbRating: true;
        imdbVotes: true;
        voteAverage: true;
        voteCount: true;
      };
    }): Promise<{
      imdbRating: number | null;
      imdbVotes: number | null;
      voteAverage: number;
      voteCount: number;
    } | null>;
    update(args: {
      where: { id: number };
      data: {
        imdbRating?: number;
        imdbVotes?: number;
        externalScore?: number | null;
        worthScore?: number | null;
      };
    }): Promise<unknown>;
  };
  seriesVerdict: {
    aggregate(args: {
      where: { seriesId: number };
      _avg: { score: true };
      _count: { _all: true };
    }): Promise<{
      _avg: { score: number | null };
      _count: { _all: number };
    }>;
  };
  episodeRating: {
    deleteMany(args: { where: { seriesId: number } }): Promise<unknown>;
    createMany(args: {
      data: Array<{
        seriesId: number;
        seasonNumber: number;
        episodeNumber: number;
        rating: number;
        votes: number;
      }>;
      skipDuplicates: boolean;
    }): Promise<unknown>;
  };
}

/**
 * Store IMDb series + episode ratings for the given series from the
 * local datasets, then recompute each stored worth score. Shared by
 * the importer (newly imported series) and the worth-score backfill
 * script (existing series).
 *
 * Dataset policy: import paths never download — a missing file means
 * that part is skipped (scores still recompute from whatever is
 * stored). Only an explicit backfill run passes downloadMissing.
 * Episode rows are replaced only for series the dataset actually has
 * episodes for, so a partial dataset can never wipe stored rows.
 */
export async function applyImdbRatings(
  prisma: ImdbRatingsPrisma,
  datasets: ImdbDatasetsService,
  targets: ImdbRatingsTarget[],
  options: {
    downloadMissing?: boolean;
    /** Re-download dataset files even when cached (fresh IMDb data). */
    refreshDatasets?: boolean;
    onProgress?: (
      stage: 'ratings' | 'episodes' | 'recompute',
      done: number,
      total: number,
    ) => void;
  } = {},
): Promise<ImdbRatingsApplyResult> {
  const result: ImdbRatingsApplyResult = {
    withImdbId: 0,
    withRating: 0,
    withEpisodes: 0,
    episodeRows: 0,
    ratingsDataset: false,
    episodeDataset: false,
  };
  const withImdbId = targets.filter(
    (target): target is { id: number; imdbId: string } =>
      target.imdbId !== null && target.imdbId !== '',
  );
  result.withImdbId = withImdbId.length;

  try {
    if (withImdbId.length > 0) {
      if (options.downloadMissing) {
        await datasets.ensureDataset('ratings', {
          force: options.refreshDatasets ?? false,
        });
        await datasets.ensureDataset('episode', {
          force: options.refreshDatasets ?? false,
        });
      }

      result.ratingsDataset = await datasets.hasCachedDataset('ratings');
      result.episodeDataset = await datasets.hasCachedDataset('episode');
      const imdbIds = new Set(withImdbId.map((target) => target.imdbId));

      if (result.ratingsDataset) {
        const ratings = await datasets.loadRatings(imdbIds);

        let ratingsDone = 0;

        for (const target of withImdbId) {
          const rating = ratings.get(target.imdbId);

          if (rating) {
            await prisma.series.update({
              where: { id: target.id },
              data: { imdbRating: rating.rating, imdbVotes: rating.votes },
            });
            result.withRating += 1;
          }

          ratingsDone += 1;
          options.onProgress?.('ratings', ratingsDone, withImdbId.length);
        }
      } else {
        logger.warn(
          'IMDb title.ratings dataset not cached — skipping IMDb ' +
            'series ratings (run the worth-score backfill to download it)',
        );
      }

      if (result.ratingsDataset && result.episodeDataset) {
        const episodeRatings = await datasets.loadEpisodeRatings(imdbIds);

        let episodesDone = 0;

        for (const target of withImdbId) {
          const episodes = episodeRatings.get(target.imdbId);
          episodesDone += 1;
          options.onProgress?.('episodes', episodesDone, withImdbId.length);

          if (!episodes || episodes.length === 0) {
            continue;
          }

          await prisma.episodeRating.deleteMany({
            where: { seriesId: target.id },
          });

          for (
            let offset = 0;
            offset < episodes.length;
            offset += EPISODE_CREATE_CHUNK
          ) {
            await prisma.episodeRating.createMany({
              data: episodes
                .slice(offset, offset + EPISODE_CREATE_CHUNK)
                .map((episode) => ({
                  seriesId: target.id,
                  seasonNumber: episode.seasonNumber,
                  episodeNumber: episode.episodeNumber,
                  rating: episode.rating,
                  votes: episode.votes,
                })),
              skipDuplicates: true,
            });
          }

          result.withEpisodes += 1;
          result.episodeRows += episodes.length;
        }
      } else if (!result.episodeDataset) {
        logger.warn(
          'IMDb title.episode dataset not cached — skipping episode ' +
            'ratings (run the worth-score backfill to download it)',
        );
      }
    }
  } finally {
    // Scores recompute even when a dataset is missing or failed: the
    // stored value must always match stored inputs + site votes.
    let recomputeDone = 0;

    for (const target of targets) {
      await recomputeSeriesWorthScore(prisma, target.id);
      recomputeDone += 1;
      options.onProgress?.('recompute', recomputeDone, targets.length);
    }
  }

  return result;
}
