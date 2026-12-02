import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SeriesImportData } from './import.types';
import { ImportVerificationService } from './import.verification.service';
import type { ImportReviewService } from './import-review.service';
import type { OmdbTiebreaker } from './omdb.types';
import type { OmdbClient } from './omdb.client';
import type { TvmazeClient } from './tvmaze.client';
import type { TvmazeVerificationData } from './tvmaze.types';

const series: SeriesImportData = {
  tmdbId: 1396,
  title: 'Breaking Bad',
  originalTitle: 'Breaking Bad',
  originalLanguage: 'en',
  persianTitle: null,
  overview: 'A chemistry teacher turns to crime.',
  overviewFa: null,
  type: 'SERIES',
  status: 'ENDED',
  firstAirYear: 2008,
  lastAirYear: 2013,
  seasonCount: 5,
  episodeCount: 62,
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
  const lookupByTitle = vi.fn();
  const omdbLookup = vi.fn();
  const record = vi.fn();

  const tvmazeClient = { lookupByTitle } as unknown as TvmazeClient;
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

  it('accepts an agreeing series without calling OMDb or the review list', async () => {
    lookupByTitle.mockResolvedValue(tvmazeMatch);

    const result = await service.verify(series);

    expect(result.ok).toBe(true);
    expect(omdbLookup).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it('treats status casing as equal', async () => {
    lookupByTitle.mockResolvedValue({
      ...tvmazeMatch,
      status: 'ended',
    });

    const result = await service.verify({
      ...series,
      status: 'ENDED',
    });

    expect(result.ok).toBe(true);
    expect(omdbLookup).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it('rejects a mismatched series, calls OMDb once, and lists it', async () => {
    lookupByTitle.mockResolvedValue({
      ...tvmazeMatch,
      seasonCount: 4,
      episodeCount: 50,
    });
    omdbLookup.mockResolvedValue(omdbResult);

    const result = await service.verify(series);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map((issue) => issue.field)).toEqual([
        'seasonCount',
        'episodeCount',
      ]);
    }
    expect(omdbLookup).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('lists a series when TVmaze has no matching record', async () => {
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
    lookupByTitle.mockRejectedValue(new Error('TVmaze request failed'));
    omdbLookup.mockResolvedValue(omdbResult);

    const result = await service.verify(series);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.tvmazeValue).toBe('TVmaze request failed');
    }
    expect(record).toHaveBeenCalledTimes(1);
  });
});
