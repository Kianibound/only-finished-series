import { describe, expect, it } from 'vitest';
import {
  mapEpisodeRuntime,
  mapTmdbCredits,
  mapTmdbSeries,
  mapTmdbType,
  pickOfficialTrailer,
  slugifyName,
} from './import.mapper';
import type { TmdbSeriesDetailsWithCredits } from './tmdb.types';

const baseDetails: TmdbSeriesDetailsWithCredits = {
  id: 1396,
  name: 'Breaking Bad',
  original_name: 'Breaking Bad',
  overview: 'A chemistry teacher turns to crime.',
  status: 'Ended',
  type: 'Scripted',
  original_language: 'EN',
  origin_country: ['us'],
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
  credits: {
    id: 1396,
    cast: [],
    crew: [],
  },
  videos: {
    id: 1396,
    results: [],
  },
  created_by: [],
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

describe('mapEpisodeRuntime', () => {
  it('keeps a single runtime value', () => {
    expect(mapEpisodeRuntime([47])).toBe(47);
  });

  it('averages several runtime values and rounds to the nearest minute', () => {
    expect(mapEpisodeRuntime([30, 45, 60])).toBe(45);
    expect(mapEpisodeRuntime([42, 47])).toBe(45);
  });

  it('returns null when the list is empty or has no positive values', () => {
    expect(mapEpisodeRuntime([])).toBeNull();
    expect(mapEpisodeRuntime(undefined)).toBeNull();
    expect(mapEpisodeRuntime([0, -5, Number.NaN])).toBeNull();
  });

  it('ignores non-positive values when averaging', () => {
    expect(mapEpisodeRuntime([0, 40, 50])).toBe(45);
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
    expect(result.data.originalLanguage).toBe('en');
    expect(result.data.originCountry).toBe('US');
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

  it('normalizes origin facts and skips blank country entries', () => {
    const result = mapTmdbSeries({
      ...baseDetails,
      original_language: ' JA ',
      origin_country: ['', ' jp '],
    });

    if (!result.ok) {
      throw new Error(`Expected a mapped series, got ${result.reason}`);
    }

    expect(result.data.originalLanguage).toBe('ja');
    expect(result.data.originCountry).toBe('JP');
  });

  it('maps missing origin facts to null, never blank strings', () => {
    const result = mapTmdbSeries({
      ...baseDetails,
      original_language: '  ',
      origin_country: [],
    });

    if (!result.ok) {
      throw new Error(`Expected a mapped series, got ${result.reason}`);
    }

    expect(result.data.originalLanguage).toBeNull();
    expect(result.data.originCountry).toBeNull();
  });

  it('maps a canceled series and keeps its status distinct', () => {
    const result = mapTmdbSeries({ ...baseDetails, status: 'Canceled' });

    if (!result.ok) {
      throw new Error(`Expected a mapped series, got ${result.reason}`);
    }

    expect(result.data.status).toBe('CANCELED');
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

describe('mapTmdbCredits', () => {
  it('maps top-billed cast, directors, writers, and creators', () => {
    const credits = mapTmdbCredits({
      ...baseDetails,
      credits: {
        id: baseDetails.id,
        cast: [
          {
            id: 1,
            name: 'Walter White',
            character: 'Walter White',
            order: 0,
            profile_path: '/walter.jpg',
          },
          {
            id: 2,
            name: 'Jesse Pinkman',
            character: 'Jesse Pinkman',
            order: 1,
            profile_path: '/jesse.jpg',
          },
        ],
        crew: [
          {
            id: 3,
            name: 'Vince Gilligan',
            job: 'Director',
            profile_path: '/vince.jpg',
          },
          {
            id: 4,
            name: 'Writer Person',
            job: 'Writer',
            profile_path: null,
          },
          {
            id: 5,
            name: 'Producer Person',
            job: 'Producer',
            profile_path: null,
          },
        ],
      },
      created_by: [
        {
          id: 6,
          name: 'Creator Person',
          profile_path: null,
        },
      ],
    });

    expect(credits.map((credit) => credit.role)).toEqual([
      'CAST',
      'CAST',
      'DIRECTOR',
      'WRITER',
      'CREATOR',
    ]);
    expect(credits.map((credit) => credit.name)).toEqual([
      'Walter White',
      'Jesse Pinkman',
      'Vince Gilligan',
      'Writer Person',
      'Creator Person',
    ]);
  });

  it('keeps only the first ten cast members', () => {
    const cast = Array.from({ length: 15 }, (_, index) => ({
      id: index + 1,
      name: `Actor ${index + 1}`,
      character: `Character ${index + 1}`,
      order: index,
      profile_path: null,
    }));

    const credits = mapTmdbCredits({
      ...baseDetails,
      credits: {
        id: baseDetails.id,
        cast,
        crew: [],
      },
    });

    expect(credits).toHaveLength(10);
    expect(credits[0]?.name).toBe('Actor 1');
    expect(credits[9]?.name).toBe('Actor 10');
  });

  it('deduplicates a person within the same role', () => {
    const credits = mapTmdbCredits({
      ...baseDetails,
      credits: {
        id: baseDetails.id,
        cast: [
          {
            id: 1,
            name: 'Same Actor',
            character: 'Role One',
            order: 0,
            profile_path: null,
          },
          {
            id: 1,
            name: 'Same Actor',
            character: 'Role Two',
            order: 1,
            profile_path: null,
          },
        ],
        crew: [],
      },
    });

    expect(credits).toHaveLength(1);
  });
});

describe('pickOfficialTrailer', () => {
  it('picks the first official YouTube trailer', () => {
    const trailer = pickOfficialTrailer([
      {
        id: 'teaser',
        name: 'Teaser',
        key: 'teaser-key',
        site: 'YouTube',
        type: 'Teaser',
        official: true,
        published_at: '2013-01-01T00:00:00.000Z',
      },
      {
        id: 'trailer',
        name: 'Official Trailer',
        key: 'trailer-key',
        site: 'YouTube',
        type: 'Trailer',
        official: true,
        published_at: '2013-02-01T00:00:00.000Z',
      },
    ]);

    expect(trailer).toEqual({
      site: 'YouTube',
      key: 'trailer-key',
      type: 'Trailer',
    });
  });

  it('ignores non-official, non-YouTube, and non-trailer videos', () => {
    const trailer = pickOfficialTrailer([
      {
        id: 'unofficial',
        name: 'Unofficial Trailer',
        key: 'unofficial-key',
        site: 'YouTube',
        type: 'Trailer',
        official: false,
        published_at: '2013-01-01T00:00:00.000Z',
      },
      {
        id: 'vimeo',
        name: 'Vimeo Trailer',
        key: 'vimeo-key',
        site: 'Vimeo',
        type: 'Trailer',
        official: true,
        published_at: '2013-01-01T00:00:00.000Z',
      },
      {
        id: 'clip',
        name: 'Clip',
        key: 'clip-key',
        site: 'YouTube',
        type: 'Clip',
        official: true,
        published_at: '2013-01-01T00:00:00.000Z',
      },
    ]);

    expect(trailer).toBeNull();
  });

  it('returns null when there are no videos', () => {
    expect(pickOfficialTrailer([])).toBeNull();
  });
});

describe('mapTmdbSeries trailer', () => {
  it('includes the official trailer in the mapped data', () => {
    const result = mapTmdbSeries({
      ...baseDetails,
      videos: {
        id: baseDetails.id,
        results: [
          {
            id: 'trailer',
            name: 'Official Trailer',
            key: 'trailer-key',
            site: 'YouTube',
            type: 'Trailer',
            official: true,
            published_at: '2013-02-01T00:00:00.000Z',
          },
        ],
      },
    });

    if (!result.ok) {
      throw new Error(`Expected a mapped series, got ${result.reason}`);
    }

    expect(result.data.trailer).toEqual({
      site: 'YouTube',
      key: 'trailer-key',
      type: 'Trailer',
    });
  });
});
