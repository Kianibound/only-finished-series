import type { CreditRole, SeriesType } from '../generated/prisma/client';
import type {
  ImportCredit,
  ImportGenre,
  ImportNetwork,
  ImportSeason,
  ImportTrailer,
  SeriesMappingResult,
} from './import.types';
import type {
  TmdbSeriesDetailsWithCredits,
  TmdbTvDetails,
  TmdbVideo,
} from './tmdb.types';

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

export function mapEpisodeRuntime(
  runtimes: number[] | null | undefined,
): number | null {
  const values = (runtimes ?? [])
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0);

  if (values.length === 0) {
    return null;
  }

  if (values.length === 1) {
    return Math.round(values[0] as number);
  }

  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.round(average);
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

export function mapTmdbCredits(
  details: TmdbSeriesDetailsWithCredits,
): ImportCredit[] {
  const byKey = new Map<string, ImportCredit>();

  function add(credit: ImportCredit): void {
    const key = `${credit.personTmdbId}:${credit.role}`;
    byKey.set(key, credit);
  }

  const cast = details.credits.cast
    .filter((member) => member.name.trim())
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
    .slice(0, 10);

  for (const member of cast) {
    const role: CreditRole = 'CAST';
    add({
      personTmdbId: member.id,
      name: member.name.trim(),
      role,
      character: member.character?.trim() || null,
      order: member.order,
      profilePath: member.profile_path,
    });
  }

  for (const member of details.credits.crew) {
    const job = member.job.trim().toLowerCase();

    if (job !== 'director' && job !== 'writer') {
      continue;
    }

    const role: CreditRole = job === 'director' ? 'DIRECTOR' : 'WRITER';
    add({
      personTmdbId: member.id,
      name: member.name.trim(),
      role,
      character: null,
      order: null,
      profilePath: member.profile_path,
    });
  }

  for (const creator of details.created_by ?? []) {
    const role: CreditRole = 'CREATOR';
    add({
      personTmdbId: creator.id,
      name: creator.name.trim(),
      role,
      character: null,
      order: null,
      profilePath: creator.profile_path,
    });
  }

  return [...byKey.values()];
}

export function pickOfficialTrailer(videos: TmdbVideo[]): ImportTrailer | null {
  const trailer = videos.find(
    (video) =>
      video.official === true &&
      video.type === 'Trailer' &&
      video.site === 'YouTube' &&
      video.key.trim() !== '',
  );

  if (!trailer) {
    return null;
  }

  return {
    site: trailer.site,
    key: trailer.key,
    type: trailer.type,
  };
}

/**
 * Normalized origin facts, shared by the importer and the
 * language/country backfills so every write path stores the same
 * shape the region filters compare against ('ja', 'JP', ...):
 * language lower-case, country upper-case, blank = null. Country
 * takes the first non-blank entry — TMDB sometimes leads with ''.
 */
export function mapOriginalLanguage(
  value: string | null | undefined,
): string | null {
  return value?.trim().toLowerCase() || null;
}

export function mapOriginCountry(
  values: string[] | null | undefined,
): string | null {
  for (const value of values ?? []) {
    const country = value?.trim().toUpperCase();

    if (country) {
      return country;
    }
  }

  return null;
}

export function mapTmdbStatus(
  status: string | null | undefined,
): 'ENDED' | 'CANCELED' | null {
  if (status === 'Ended') {
    return 'ENDED';
  }

  if (status === 'Canceled') {
    return 'CANCELED';
  }

  return null;
}

export function mapTmdbSeries(
  details: TmdbSeriesDetailsWithCredits,
): SeriesMappingResult {
  const type = mapTmdbType(details.type);

  if (!type) {
    return {
      ok: false,
      tmdbId: details.id,
      reason: 'unsupported_type',
    };
  }

  const status = mapTmdbStatus(details.status);

  if (!status) {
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
      originalLanguage: mapOriginalLanguage(details.original_language),
      originCountry: mapOriginCountry(details.origin_country),
      externalIds: {
        imdbId: details.external_ids?.imdb_id?.trim() || null,
        tvdbId:
          details.external_ids?.tvdb_id !== undefined &&
          details.external_ids?.tvdb_id !== null
            ? String(details.external_ids.tvdb_id)
            : null,
      },
      persianTitle: null,
      overview: details.overview.trim(),
      overviewFa: null,
      type,
      status,
      firstAirYear: parseYear(details.first_air_date),
      lastAirYear: parseYear(details.last_air_date),
      seasonCount: details.number_of_seasons ?? 0,
      episodeCount: details.number_of_episodes ?? 0,
      episodeRuntime: mapEpisodeRuntime(details.episode_run_time),
      voteAverage: Number.isFinite(details.vote_average)
        ? details.vote_average
        : 0,
      voteCount: Number.isFinite(details.vote_count) ? details.vote_count : 0,
      posterPath: details.poster_path,
      backdropPath: details.backdrop_path,
      genres: mapGenres(details.genres),
      networks: mapNetworks(details.networks),
      seasons: mapSeasons(details.seasons),
      credits: mapTmdbCredits(details),
      trailer: pickOfficialTrailer(details.videos.results),
    },
  };
}
