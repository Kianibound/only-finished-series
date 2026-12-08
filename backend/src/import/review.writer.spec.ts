import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { SeriesImportData } from './import.types';
import type { OmdbTiebreaker } from './omdb.types';
import { appendReviewEntry, buildReviewEntry } from './review.writer';
import type { TvmazeVerificationData } from './tvmaze.types';
import type { VerificationIssue } from './verification.types';

const series: SeriesImportData = {
  tmdbId: 1396,
  title: 'Breaking Bad',
  originalTitle: 'Breaking Bad',
  originalLanguage: 'en',
  originCountry: null,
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

const tvmaze: TvmazeVerificationData = {
  id: 1396,
  name: 'Breaking Bad',
  status: 'Ended',
  seasonCount: 4,
  episodeCount: 62,
  firstAirYear: 2008,
};

const issues: VerificationIssue[] = [
  {
    field: 'seasonCount',
    tmdbValue: '5',
    tvmazeValue: '4',
  },
];

const omdb: OmdbTiebreaker = {
  configured: true,
  found: true,
  title: 'Breaking Bad',
  year: '2008–2013',
  totalSeasons: 5,
  error: null,
};

describe('buildReviewEntry reason line', () => {
  it('records a title-only match so agreeing values do not look like a missed match', () => {
    const entry = buildReviewEntry({
      series,
      tvmaze,
      issues: [
        {
          field: 'status',
          tmdbValue: 'title-only match',
          tvmazeValue: 'Ended',
        },
      ],
      omdb,
    });

    expect(entry).toContain(
      '- Match: title-only — TVmaze found by title, not by exact ID',
    );
    expect(entry).toContain('TVmaze match: Breaking Bad (TVmaze 1396)');
  });

  it('records TVmaze not found', () => {
    const entry = buildReviewEntry({
      series,
      tvmaze: null,
      issues: [
        {
          field: 'tvmaze',
          tmdbValue: 'found',
          tvmazeValue: 'not found',
        },
      ],
      omdb,
    });

    expect(entry).toContain('- Match: TVmaze not found');
  });

  it('adds no reason line when the values themselves explain the entry', () => {
    const entry = buildReviewEntry({
      series,
      tvmaze,
      issues,
      omdb,
    });

    expect(entry).not.toContain('- Match:');
    expect(entry).toContain('TVmaze `4`');
  });
});

describe('appendReviewEntry', () => {
  let tempDir: string | null = null;

  afterEach(async () => {
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it('appends one deduped entry per TMDB id', async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'fs-review-'));
    const filePath = join(tempDir, 'import-review.md');

    const first = await appendReviewEntry(filePath, {
      series,
      tvmaze,
      issues,
      omdb,
    });
    const second = await appendReviewEntry(filePath, {
      series,
      tvmaze,
      issues,
      omdb,
    });

    const content = await readFile(filePath, 'utf8');

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(content.match(/<!-- tmdb:1396 -->/g)).toHaveLength(1);
    expect(content).toContain('Breaking Bad (TMDB 1396)');
    expect(content).toContain('TVmaze `4`');
    expect(content).toContain('OMDb: Breaking Bad');
  });
});
