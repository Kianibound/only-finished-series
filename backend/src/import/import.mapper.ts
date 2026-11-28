import type { SeriesType } from '../generated/prisma/client';
import type {
  ImportGenre,
  ImportNetwork,
  ImportSeason,
  SeriesMappingResult,
} from './import.types';
import type { TmdbTvDetails } from './tmdb.types';

export function mapTmdbType(
  type: number | string | undefined,
): SeriesType | null {
  if (type === 2) {
    return 'MINISERIES';
  }

  if (type === 4) {
    return 'SERIES';
  }

  if (typeof type !== 'string') {
    return null;
  }

  switch (type.trim().toLowerCase()) {
    case 'miniseries':
    case 'mini-series':
      return 'MINISERIES';
    case 'scripted':
      return 'SERIES';
    default:
      return null;
  }
}

export function slugifyName(value: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return slug || 'unknown';
}

function parseYear(value: string | null | undefined): number | null {
  if (!value) {
    return null;
  }

  const year = Number(value.slice(0, 4));
  return Number.isInteger(year) && year > 0 ? year : null;
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function mapGenres(genres: TmdbTvDetails['genres']): ImportGenre[] {
  const byName = new Map<string, ImportGenre>();

  for (const genre of genres) {
    const name = genre.name.trim();

    if (!name) {
      continue;
    }

    byName.set(name, {
      tmdbId: genre.id,
      name,
      slug: slugifyName(name),
    });
  }

  return [...byName.values()];
}

function mapNetworks(networks: TmdbTvDetails['networks']): ImportNetwork[] {
  const byTmdbId = new Map<number, ImportNetwork>();

  for (const network of networks) {
    const name = network.name.trim();

    if (!name) {
      continue;
    }

    byTmdbId.set(network.id, {
      tmdbId: network.id,
      name,
      slug: slugifyName(name),
      logoPath: network.logo_path,
    });
  }

  return [...byTmdbId.values()];
}

function mapSeasons(seasons: TmdbTvDetails['seasons']): ImportSeason[] {
  return seasons
    .filter((season) => season.season_number > 0)
    .sort((a, b) => a.season_number - b.season_number)
    .map((season) => ({
      seasonNumber: season.season_number,
      episodeCount: season.episode_count ?? 0,
      airDate: parseDate(season.air_date),
      posterPath: season.poster_path,
    }));
}

export function mapTmdbSeries(details: TmdbTvDetails): SeriesMappingResult {
  const type = mapTmdbType(details.type);

  if (!type) {
    return {
      ok: false,
      tmdbId: details.id,
      reason: 'unsupported_type',
    };
  }

  if (details.status !== 'Ended') {
    return {
      ok: false,
      tmdbId: details.id,
      reason: 'not_ended',
    };
  }

  const title = details.name.trim() || details.original_name.trim();

  if (!title) {
    return {
      ok: false,
      tmdbId: details.id,
      reason: 'missing_title',
    };
  }

  const originalTitle = details.original_name.trim() || title;

  return {
    ok: true,
    data: {
      tmdbId: details.id,
      title,
      originalTitle,
      persianTitle: null,
      overview: details.overview.trim(),
      overviewFa: null,
      type,
      status: 'ENDED',
      firstAirYear: parseYear(details.first_air_date),
      lastAirYear: parseYear(details.last_air_date),
      seasonCount: details.number_of_seasons ?? 0,
      episodeCount: details.number_of_episodes ?? 0,
      voteAverage: Number.isFinite(details.vote_average)
        ? details.vote_average
        : 0,
      voteCount: Number.isFinite(details.vote_count) ? details.vote_count : 0,
      posterPath: details.poster_path,
      backdropPath: details.backdrop_path,
      genres: mapGenres(details.genres),
      networks: mapNetworks(details.networks),
      seasons: mapSeasons(details.seasons),
    },
  };
}
