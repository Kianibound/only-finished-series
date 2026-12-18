import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SeriesImportData } from './import.types';
import {
  applyTwoOfThree,
  ImportVerificationService,
} from './import.verification.service';
import type { ImportReviewService } from './import-review.service';
import type { OmdbTiebreaker } from './omdb.types';
import type { OmdbClient } from './omdb.client';
import type { TvmazeClient } from './tvmaze.client';
import type { TvmazeVerificationData } from './tvmaze.types';
import type { VerificationAssessment } from './verification.types';

const externalIds = { imdbId: 'tt0903747', tvdbId: '81189' };

const series: SeriesImportData = {
  tmdbId: 1396,
  title: 'Breaking Bad',
  originalTitle: 'Breaking Bad',
  originalLanguage: 'en',
  originCountry: null,
  externalIds,
  persianTitle: null,
  overview: 'A chemistry teacher turns to crime.',
  overviewFa: null,
  type: 'SERIES',
  status: 'ENDED',
  firstAirYear: 2008,
  lastAirYear: 2013,
  seasonCount: 5,
  episodeCount: 62,
  episodeRuntime: 47,
  voteAverage: 8.9,
  voteCount: 14000,
  posterPath: '/poster.jpg',
  backdropPath: '/backdrop.jpg',
  genres: [],
  networks: [],
  seasons: [],
  credits: [],
  trailer: null,
};

const tvmazeMatch: TvmazeVerificationData = {
  id: 1396,
  name: 'Breaking Bad',
  status: 'Ended',
  seasonCount: 5,
  episodeCount: 62,
  firstAirYear: 2008,
};

const omdbResult: OmdbTiebreaker = {
  configured: true,
  found: true,
  title: 'Breaking Bad',
  year: '2008–2013',
  totalSeasons: 5,
  error: null,
};

describe('ImportVerificationService', () => {
  const lookupByExternalId = vi.fn();
  const lookupByTitle = vi.fn();
  const omdbLookup = vi.fn();
  const record = vi.fn();

  const tvmazeClient = {
    lookupByExternalId,
    lookupByTitle,
  } as unknown as TvmazeClient;
  const omdbClient = {
    lookup: omdbLookup,
    isConfigured: true,
  } as unknown as OmdbClient;
  const reviewService = { record } as unknown as ImportReviewService;

  const service = new ImportVerificationService(
    tvmazeClient,
    omdbClient,
    reviewService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    record.mockResolvedValue(true);
  });

  it('reports a TVmaze lookup failure as transient, writing no review entry', async () => {
    lookupByExternalId.mockRejectedValue(
      new Error('TVmaze request failed for /lookup/shows: 403 Forbidden'),
    );

    const result = await service.verify(series);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.transient).toBe(true);
      expect(result.lookupError).toContain('403');
    }
    expect(record).not.toHaveBeenCalled();
    expect(omdbLookup).not.toHaveBeenCalled();
  });

  it('accepts an exact-ID match with no disagreements', async () => {
    lookupByExternalId.mockResolvedValue(tvmazeMatch);

    const result = await service.verify(series);

    expect(result.ok).toBe(true);
    expect(result.assessment.matchType).toBe('exact-id');
    expect(result.assessment.endedVerdict).toBe('confirmed-finished');
    expect(omdbLookup).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it('accepts a TVmaze Canceled status as finished', async () => {
    lookupByExternalId.mockResolvedValue({
      ...tvmazeMatch,
      status: 'Canceled',
    });

    const result = await service.verify(series);

    expect(result.ok).toBe(true);
    expect(result.assessment.sources).toEqual(['tmdb', 'tvmaze']);
  });

  it('keeps count/year disagreements as warnings, not blockers', async () => {
    lookupByExternalId.mockResolvedValue({
      ...tvmazeMatch,
      seasonCount: 4,
      episodeCount: 50,
    });

    const result = await service.verify(series);

    expect(result.ok).toBe(true);
    expect(result.assessment.warnings.map((warning) => warning.field)).toEqual([
      'seasonCount',
      'episodeCount',
    ]);
    expect(omdbLookup).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it('accepts a title-only match when every field agrees', async () => {
    lookupByExternalId.mockResolvedValue(null);
    lookupByTitle.mockResolvedValue(tvmazeMatch);

    const result = await service.verify(series);

    expect(result.ok).toBe(true);
    expect(result.assessment.matchType).toBe('title-only');
    expect(result.assessment.endedVerdict).toBe('confirmed-finished');
    expect(result.assessment.sources).toEqual(['tmdb', 'tvmaze']);
    expect(omdbLookup).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it('lists a title-only match when the seasons disagree', async () => {
    lookupByExternalId.mockResolvedValue(null);
    lookupByTitle.mockResolvedValue({ ...tvmazeMatch, seasonCount: 4 });
    omdbLookup.mockResolvedValue(omdbResult);

    const result = await service.verify(series);

    expect(result.ok).toBe(false);
    expect(result.assessment.matchType).toBe('title-only');
    expect(result.assessment.endedVerdict).toBe('unknown');
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('lists a title-only match when the episodes disagree', async () => {
    lookupByExternalId.mockResolvedValue(null);
    lookupByTitle.mockResolvedValue({ ...tvmazeMatch, episodeCount: 50 });
    omdbLookup.mockResolvedValue(omdbResult);

    const result = await service.verify(series);

    expect(result.ok).toBe(false);
    expect(result.assessment.matchType).toBe('title-only');
    expect(result.assessment.endedVerdict).toBe('unknown');
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('lists a title-only match when the first air year disagrees', async () => {
    lookupByExternalId.mockResolvedValue(null);
    lookupByTitle.mockResolvedValue({ ...tvmazeMatch, firstAirYear: 2007 });
    omdbLookup.mockResolvedValue(omdbResult);

    const result = await service.verify(series);

    expect(result.ok).toBe(false);
    expect(result.assessment.matchType).toBe('title-only');
    expect(result.assessment.endedVerdict).toBe('unknown');
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('lists a title-only match when TVmaze says it is still running', async () => {
    lookupByExternalId.mockResolvedValue(null);
    lookupByTitle.mockResolvedValue({ ...tvmazeMatch, status: 'Running' });
    omdbLookup.mockResolvedValue(omdbResult);

    const result = await service.verify(series);

    expect(result.ok).toBe(false);
    expect(result.assessment.matchType).toBe('title-only');
    expect(result.assessment.endedVerdict).toBe('unknown');
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('lists a series when TVmaze says it is still running', async () => {
    lookupByExternalId.mockResolvedValue({
      ...tvmazeMatch,
      status: 'Running',
    });
    omdbLookup.mockResolvedValue(omdbResult);

    const result = await service.verify(series);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.field).toBe('status');
    }
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('confirms a series when TVmaze has no matching record but IMDb ended', async () => {
    lookupByExternalId.mockResolvedValue(null);
    lookupByTitle.mockResolvedValue(null);
    omdbLookup.mockResolvedValue({
      ...omdbResult,
      found: false,
      error: 'not found',
    });

    const result = await service.verify(series, { imdbEndYear: 2013 });

    expect(result.ok).toBe(true);
    expect(result.assessment.matchType).toBe('none');
    expect(result.assessment.endedVerdict).toBe('confirmed-finished');
    expect(result.assessment.sources).toEqual(['tmdb', 'imdb']);
    expect(omdbLookup).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it('lists a series when TVmaze has no matching record and IMDb has no end year', async () => {
    lookupByExternalId.mockResolvedValue(null);
    lookupByTitle.mockResolvedValue(null);
    omdbLookup.mockResolvedValue({
      ...omdbResult,
      found: false,
      error: 'not found',
    });

    const result = await service.verify(series, { imdbEndYear: null });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.field).toBe('tvmaze');
    }
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('lists a series when TVmaze has no matching record', async () => {
    lookupByExternalId.mockResolvedValue(null);
    lookupByTitle.mockResolvedValue(null);
    omdbLookup.mockResolvedValue({
      ...omdbResult,
      found: false,
      error: 'not found',
    });

    const result = await service.verify(series);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.field).toBe('tvmaze');
    }
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('does not list a series when the TVmaze lookup fails transiently', async () => {
    lookupByExternalId.mockRejectedValue(new Error('TVmaze request failed'));

    const result = await service.verify(series);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.tvmazeValue).toBe('TVmaze request failed');
      expect(result.transient).toBe(true);
    }
    // No polluted review entry and no OMDb quota spent on a transient error.
    expect(record).not.toHaveBeenCalled();
    expect(omdbLookup).not.toHaveBeenCalled();
  });
});

describe('applyTwoOfThree', () => {
  const now = new Date('2026-06-01');

  function makeAssessment(
    overrides: Partial<VerificationAssessment>,
  ): VerificationAssessment {
    return {
      endedVerdict: 'unknown',
      matchType: 'none',
      tvmaze: null,
      warnings: [],
      sources: ['tmdb'],
      ...overrides,
    };
  }

  const running: VerificationAssessment = makeAssessment({
    endedVerdict: 'running',
    matchType: 'exact-id',
    tvmaze: {
      id: 1,
      name: 'Example',
      status: 'Running',
      seasonCount: 1,
      episodeCount: 10,
      firstAirYear: 2010,
    },
  });

  const confirmedExact: VerificationAssessment = makeAssessment({
    endedVerdict: 'confirmed-finished',
    matchType: 'exact-id',
    tvmaze: {
      id: 1,
      name: 'Example',
      status: 'Ended',
      seasonCount: 1,
      episodeCount: 10,
      firstAirYear: 2010,
    },
    sources: ['tmdb', 'tvmaze'],
  });

  it('confirms TMDB + TVmaze without any IMDb vote', () => {
    const result = applyTwoOfThree(
      confirmedExact,
      { tmdbStatus: 'ENDED', imdbEndYear: null },
      now,
    );

    expect(result.endedVerdict).toBe('confirmed-finished');
    expect(result.sources).toEqual(['tmdb', 'tvmaze']);
  });

  it('confirms TMDB + IMDb when TVmaze says running', () => {
    const result = applyTwoOfThree(
      running,
      { tmdbStatus: 'ENDED', imdbEndYear: 2015 },
      now,
    );

    expect(result.endedVerdict).toBe('confirmed-finished');
    expect(result.sources).toEqual(['tmdb', 'imdb']);
  });

  it('confirms TVmaze + IMDb when TMDB says running', () => {
    const result = applyTwoOfThree(
      confirmedExact,
      { tmdbStatus: 'Returning Series', imdbEndYear: 2015 },
      now,
    );

    expect(result.endedVerdict).toBe('confirmed-finished');
    expect(result.sources).toEqual(['tvmaze', 'imdb']);
  });

  it('confirms all three when every source agrees', () => {
    const result = applyTwoOfThree(
      confirmedExact,
      { tmdbStatus: 'ENDED', imdbEndYear: 2015 },
      now,
    );

    expect(result.endedVerdict).toBe('confirmed-finished');
    expect(result.sources).toEqual(['tmdb', 'tvmaze', 'imdb']);
  });

  it('confirms TMDB + IMDb when TVmaze has no matching record', () => {
    const result = applyTwoOfThree(
      makeAssessment({ endedVerdict: 'unknown', matchType: 'none' }),
      { tmdbStatus: 'ENDED', imdbEndYear: 1971 },
      now,
    );

    expect(result.endedVerdict).toBe('confirmed-finished');
    expect(result.sources).toEqual(['tmdb', 'imdb']);
  });

  it('keeps a running verdict with only the TMDB vote', () => {
    const result = applyTwoOfThree(
      running,
      { tmdbStatus: 'ENDED', imdbEndYear: null },
      now,
    );

    expect(result).toBe(running);
  });

  it('keeps a running verdict when the IMDb end year is in the future', () => {
    const result = applyTwoOfThree(
      running,
      { tmdbStatus: 'ENDED', imdbEndYear: 2027 },
      now,
    );

    expect(result).toBe(running);
  });

  it('counts an end year in the current year as finished', () => {
    const result = applyTwoOfThree(
      running,
      { tmdbStatus: 'ENDED', imdbEndYear: 2026 },
      now,
    );

    expect(result.endedVerdict).toBe('confirmed-finished');
    expect(result.sources).toEqual(['tmdb', 'imdb']);
  });

  it('keeps an unknown verdict with only the IMDb vote', () => {
    const result = applyTwoOfThree(
      makeAssessment({ endedVerdict: 'unknown', matchType: 'none' }),
      { tmdbStatus: 'Returning Series', imdbEndYear: 1971 },
      now,
    );

    expect(result.endedVerdict).toBe('unknown');
  });

  it('keeps an unknown verdict when TVmaze is missing and IMDb has no end year', () => {
    const result = applyTwoOfThree(
      makeAssessment({ endedVerdict: 'unknown', matchType: 'none' }),
      { tmdbStatus: 'ENDED', imdbEndYear: null },
      now,
    );

    expect(result.endedVerdict).toBe('unknown');
  });
});
