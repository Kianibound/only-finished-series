import { describe, expect, it } from 'vitest';
import { mapTmdbSeries, mapTmdbType, slugifyName } from './import.mapper';
import type { TmdbTvDetails } from './tmdb.types';

const baseDetails: TmdbTvDetails = {
  id: 1396,
  name: 'Breaking Bad',
  original_name: 'Breaking Bad',
  overview: 'A chemistry teacher turns to crime.',
  status: 'Ended',
  type: 'Scripted',
  first_air_date: '2008-01-20',
  last_air_date: '2013-09-29',
  number_of_seasons: 5,
  number_of_episodes: 62,
  vote_average: 8.9,
  vote_count: 14000,
  poster_path: '/poster.jpg',
  backdrop_path: '/backdrop.jpg',
  genres: [
    { id: 18, name: 'Drama' },
    { id: 80, name: 'Crime' },
  ],
  networks: [{ id: 174, name: 'AMC', logo_path: '/amc.png' }],
  seasons: [
    {
      season_number: 0,
      episode_count: 5,
      air_date: '2009-02-17',
      poster_path: '/specials.jpg',
    },
    {
      season_number: 1,
      episode_count: 7,
      air_date: '2008-01-20',
      poster_path: '/season-1.jpg',
    },
    {
      season_number: 2,
      episode_count: 13,
      air_date: '2009-03-08',
      poster_path: null,
    },
  ],
};

describe('mapTmdbType', () => {
  it('maps miniseries and scripted types', () => {
    expect(mapTmdbType(2)).toBe('MINISERIES');
    expect(mapTmdbType(4)).toBe('SERIES');
    expect(mapTmdbType('Miniseries')).toBe('MINISERIES');
    expect(mapTmdbType('Scripted')).toBe('SERIES');
  });

  it('returns null for unsupported types', () => {
    expect(mapTmdbType(3)).toBeNull();
    expect(mapTmdbType('Documentary')).toBeNull();
    expect(mapTmdbType(undefined)).toBeNull();
  });
});

describe('slugifyName', () => {
  it('creates stable slugs from English names', () => {
    expect(slugifyName('Sci-Fi & Fantasy')).toBe('sci-fi-and-fantasy');
    expect(slugifyName('  AMC  ')).toBe('amc');
  });
});

describe('mapTmdbSeries', () => {
  it('maps a scripted ended series to Prisma data', () => {
    const result = mapTmdbSeries(baseDetails);

    if (!result.ok) {
      throw new Error(`Expected a mapped series, got ${result.reason}`);
    }

    expect(result.data.type).toBe('SERIES');
    expect(result.data.title).toBe('Breaking Bad');
    expect(result.data.originalTitle).toBe('Breaking Bad');
    expect(result.data.persianTitle).toBeNull();
    expect(result.data.overviewFa).toBeNull();
    expect(result.data.status).toBe('ENDED');
    expect(result.data.firstAirYear).toBe(2008);
    expect(result.data.lastAirYear).toBe(2013);
    expect(result.data.seasonCount).toBe(5);
    expect(result.data.episodeCount).toBe(62);
    expect(result.data.voteAverage).toBe(8.9);
    expect(result.data.voteCount).toBe(14000);
    expect(result.data.posterPath).toBe('/poster.jpg');
    expect(result.data.backdropPath).toBe('/backdrop.jpg');
    expect(result.data.genres.map((genre) => genre.slug)).toEqual([
      'drama',
      'crime',
    ]);
    expect(result.data.networks).toEqual([
      {
        tmdbId: 174,
        name: 'AMC',
        slug: 'amc',
        logoPath: '/amc.png',
      },
    ]);
  });

  it('maps miniseries and skips season 0 specials', () => {
    const result = mapTmdbSeries({ ...baseDetails, type: 'Miniseries' });

    if (!result.ok) {
      throw new Error(`Expected a mapped series, got ${result.reason}`);
    }

    expect(result.data.type).toBe('MINISERIES');
    expect(result.data.seasons.map((season) => season.seasonNumber)).toEqual([
      1, 2,
    ]);
    expect(result.data.seasons[0]?.airDate?.toISOString()).toBe(
      '2008-01-20T00:00:00.000Z',
    );
    expect(result.data.seasons[1]?.posterPath).toBeNull();
  });

  it('falls back to the original title when the localized title is empty', () => {
    const result = mapTmdbSeries({
      ...baseDetails,
      name: '   ',
      original_name: 'El original',
    });

    if (!result.ok) {
      throw new Error(`Expected a mapped series, got ${result.reason}`);
    }

    expect(result.data.title).toBe('El original');
    expect(result.data.originalTitle).toBe('El original');
  });

  it('rejects a series with no title', () => {
    const result = mapTmdbSeries({
      ...baseDetails,
      name: '',
      original_name: '',
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('missing_title');
    }
  });

  it('rejects unsupported TMDB types and non-ended series', () => {
    const unsupported = mapTmdbSeries({ ...baseDetails, type: 'Reality' });
    const notEnded = mapTmdbSeries({ ...baseDetails, status: 'Returning' });

    expect(unsupported.ok).toBe(false);
    if (!unsupported.ok) {
      expect(unsupported.reason).toBe('unsupported_type');
    }

    expect(notEnded.ok).toBe(false);
    if (!notEnded.ok) {
      expect(notEnded.reason).toBe('not_ended');
    }
  });

  it('deduplicates repeated genres and networks', () => {
    const result = mapTmdbSeries({
      ...baseDetails,
      genres: [
        { id: 18, name: 'Drama' },
        { id: 18, name: 'Drama' },
      ],
      networks: [
        { id: 174, name: 'AMC', logo_path: '/amc.png' },
        { id: 174, name: 'AMC', logo_path: '/amc.png' },
      ],
    });

    if (!result.ok) {
      throw new Error(`Expected a mapped series, got ${result.reason}`);
    }

    expect(result.data.genres).toHaveLength(1);
    expect(result.data.networks).toHaveLength(1);
  });
});
