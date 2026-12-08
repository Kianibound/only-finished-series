import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SeriesImportData } from './import.types';
import {
  applyImdbTiebreak,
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
  const omdbClient = { lookup: omdbLookup } as unknown as OmdbClient;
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

  it('lists a series when the TVmaze lookup fails', async () => {
    lookupByExternalId.mockRejectedValue(new Error('TVmaze request failed'));
    omdbLookup.mockResolvedValue(omdbResult);

    const result = await service.verify(series);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.tvmazeValue).toBe('TVmaze request failed');
    }
    expect(record).toHaveBeenCalledTimes(1);
  });
});

describe('applyImdbTiebreak', () => {
  const running: VerificationAssessment = {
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
    warnings: [],
    sources: ['tmdb'],
  };

  it('confirms a running verdict when IMDb has a past end year', () => {
    const result = applyImdbTiebreak(running, 2015, new Date('2026-01-01'));

    expect(result.endedVerdict).toBe('confirmed-finished');
    expect(result.sources).toEqual(['tmdb', 'imdb']);
  });

  it('keeps the running verdict when the end year is missing or in the future', () => {
    expect(
      applyImdbTiebreak(running, null, new Date('2026-01-01')).endedVerdict,
    ).toBe('running');
    expect(
      applyImdbTiebreak(running, 2027, new Date('2026-01-01')).endedVerdict,
    ).toBe('running');
  });
});
