import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImportService } from './import.service';
import type { ImportVerificationService } from './import.verification.service';
import {
  isReviewSweepCandidate,
  ReviewSweepService,
} from './review-sweep.service';
import type { TmdbClient } from './tmdb.client';
import type { TmdbSeriesDetailsWithCredits } from './tmdb.types';
import type { VerificationAssessment } from './verification.types';

function makeDetails(id: number, name: string): TmdbSeriesDetailsWithCredits {
  return {
    id,
    name,
    original_name: name,
    overview: `${name} overview`,
    status: 'Ended',
    type: 'Scripted',
    first_air_date: '2026-01-01',
    last_air_date: '2026-03-01',
    number_of_seasons: 1,
    number_of_episodes: 14,
    episode_run_time: [45],
    vote_average: 7.5,
    vote_count: 100,
    poster_path: '/poster.jpg',
    backdrop_path: '/backdrop.jpg',
    credits: {
      id,
      cast: [],
      crew: [],
    },
    videos: {
      id,
      results: [],
    },
    created_by: [],
    genres: [{ id: 18, name: 'Drama' }],
    networks: [{ id: 174, name: 'AMC', logo_path: '/amc.png' }],
    seasons: [
      {
        season_number: 1,
        episode_count: 14,
        air_date: '2026-01-01',
        poster_path: '/season-1.jpg',
      },
    ],
  };
}

function makeAssessment(
  endedVerdict: VerificationAssessment['endedVerdict'],
  matchType: VerificationAssessment['matchType'],
): VerificationAssessment {
  return {
    endedVerdict,
    matchType,
    tvmaze: {
      id: 75892,
      name: 'Silent Echoes',
      status: 'Ended',
      seasonCount: 1,
      episodeCount: 14,
      firstAirYear: 2026,
    },
    warnings: [],
    sources: ['tmdb', 'tvmaze'],
  };
}

const candidateEntry = `## Silent Echoes (TMDB 270429)

TVmaze match: Silent Echoes (TVmaze 75892)
- Status: TMDB \`ENDED\` / TVmaze \`Ended\`
- Seasons: TMDB \`1\` / TVmaze \`1\`
- Episodes: TMDB \`14\` / TVmaze \`14\`
- First air year: TMDB \`2026\` / TVmaze \`2026\`
- OMDb: not found (Series not found!)
<!-- tmdb:270429 -->`;

const countsMismatchEntry = `## Breaking Bad (TMDB 1396)

TVmaze match: Breaking Bad (TVmaze 169)
- Status: TMDB \`ENDED\` / TVmaze \`Ended\`
- Seasons: TMDB \`5\` / TVmaze \`4\`
- Episodes: TMDB \`62\` / TVmaze \`62\`
- First air year: TMDB \`2008\` / TVmaze \`2008\`
- OMDb: Breaking Bad — Year 2008–2013, 5 seasons
<!-- tmdb:1396 -->`;

describe('isReviewSweepCandidate', () => {
  it('accepts ENDED vs Ended when all counts agree', () => {
    expect(isReviewSweepCandidate(candidateEntry)).toBe(true);
  });

  it('accepts Ended vs Canceled in either direction', () => {
    const endedCanceled = candidateEntry.replace(
      '- Status: TMDB `ENDED` / TVmaze `Ended`',
      '- Status: TMDB `ENDED` / TVmaze `Canceled`',
    );
    const canceledEnded = candidateEntry.replace(
      '- Status: TMDB `ENDED` / TVmaze `Ended`',
      '- Status: TMDB `CANCELED` / TVmaze `Ended`',
    );

    expect(isReviewSweepCandidate(endedCanceled)).toBe(true);
    expect(isReviewSweepCandidate(canceledEnded)).toBe(true);
  });

  it('rejects when seasons, episodes or year differ', () => {
    expect(isReviewSweepCandidate(countsMismatchEntry)).toBe(false);

    const episodesMismatch = candidateEntry.replace(
      '- Episodes: TMDB `14` / TVmaze `14`',
      '- Episodes: TMDB `14` / TVmaze `13`',
    );
    const yearMismatch = candidateEntry.replace(
      '- First air year: TMDB `2026` / TVmaze `2026`',
      '- First air year: TMDB `2026` / TVmaze `2025`',
    );

    expect(isReviewSweepCandidate(episodesMismatch)).toBe(false);
    expect(isReviewSweepCandidate(yearMismatch)).toBe(false);
  });

  it('rejects when TVmaze found nothing', () => {
    const noMatch = candidateEntry.replace(
      '- Status: TMDB `ENDED` / TVmaze `Ended`',
      '- Status: TMDB `ENDED` / TVmaze `n/a`',
    );

    expect(isReviewSweepCandidate(noMatch)).toBe(false);
  });

  it('rejects when a line is missing or unparseable', () => {
    const missingSeasons = candidateEntry.replace(
      '- Seasons: TMDB `1` / TVmaze `1`\n',
      '',
    );
    const noBackticks = candidateEntry.replace(
      '- Status: TMDB `ENDED` / TVmaze `Ended`',
      '- Status: TMDB ENDED / TVmaze Ended',
    );

    expect(isReviewSweepCandidate(missingSeasons)).toBe(false);
    expect(isReviewSweepCandidate(noBackticks)).toBe(false);
  });

  it('ignores the OMDb line, including HTTP 401', () => {
    const omdb401 = candidateEntry.replace(
      '- OMDb: not found (Series not found!)',
      '- OMDb: not found (HTTP 401)',
    );

    expect(isReviewSweepCandidate(omdb401)).toBe(true);
  });
});

describe('ReviewSweepService', () => {
  const fetchSeriesDetailsWithCredits = vi.fn();
  const assess = vi.fn();
  const importVerified = vi.fn();

  const tmdbClient = {
    fetchSeriesDetailsWithCredits,
  } as unknown as TmdbClient;

  const verificationService = {
    assess,
  } as unknown as ImportVerificationService;

  const importService = {
    importVerified,
  } as unknown as ImportService;

  const service = new ReviewSweepService(
    tmdbClient,
    verificationService,
    importService,
  );

  let tempDir: string | null = null;

  async function writeReviewFile(content: string): Promise<string> {
    tempDir = await mkdtemp(join(tmpdir(), 'fs-sweep-'));
    const filePath = join(tempDir, 'import-review.md');
    await writeFile(filePath, content, 'utf8');
    return filePath;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    fetchSeriesDetailsWithCredits.mockImplementation((id: number) =>
      Promise.resolve(makeDetails(id, 'Silent Echoes')),
    );
    assess.mockResolvedValue({
      assessment: makeAssessment('confirmed-finished', 'exact-id'),
      lookupError: null,
    });
    importVerified.mockResolvedValue({ imported: true, id: 1 });
  });

  afterEach(async () => {
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it('dry run checks live but imports nothing and rewrites nothing', async () => {
    const filePath = await writeReviewFile(
      `${candidateEntry}\n\n${countsMismatchEntry}\n`,
    );

    const summary = await service.runReviewSweep({ dryRun: true }, filePath);

    expect(summary.total).toBe(2);
    expect(summary.candidates).toBe(1);
    expect(summary.checked).toBe(1);
    expect(summary.imported).toBe(0);
    expect(summary.failed).toBe(0);
    expect(summary.wouldImport).toEqual([
      { tmdbId: 270429, name: 'Silent Echoes' },
    ]);
    expect(summary.stillInReview).toBe(1);
    expect(importVerified).not.toHaveBeenCalled();
    expect(await readFile(filePath, 'utf8')).toContain('tmdb:270429');
    expect(await readFile(filePath, 'utf8')).toContain('tmdb:1396');
  });

  it('imports confirmed candidates and rewrites the file with only unresolved entries', async () => {
    const filePath = await writeReviewFile(
      `${candidateEntry}\n\n${countsMismatchEntry}\n`,
    );

    const summary = await service.runReviewSweep({}, filePath);

    expect(summary.imported).toBe(1);
    expect(summary.failed).toBe(0);
    expect(summary.importedSeries).toEqual([
      { tmdbId: 270429, name: 'Silent Echoes' },
    ]);
    expect(summary.stillInReview).toBe(1);
    expect(importVerified).toHaveBeenCalledTimes(1);

    const content = await readFile(filePath, 'utf8');
    expect(content).not.toContain('tmdb:270429');
    expect(content).toContain('tmdb:1396');
  });

  it('leaves title-only candidates in the file', async () => {
    assess.mockResolvedValue({
      assessment: makeAssessment('unknown', 'title-only'),
      lookupError: null,
    });
    const filePath = await writeReviewFile(`${candidateEntry}\n`);

    const summary = await service.runReviewSweep({}, filePath);

    expect(summary.imported).toBe(0);
    expect(summary.stillInReview).toBe(1);
    expect(importVerified).not.toHaveBeenCalled();

    const content = await readFile(filePath, 'utf8');
    expect(content).toContain('tmdb:270429');
  });

  it('counts a failed fetch and leaves the entry in the file', async () => {
    fetchSeriesDetailsWithCredits.mockRejectedValue(new Error('TMDB down'));
    const filePath = await writeReviewFile(`${candidateEntry}\n`);

    const summary = await service.runReviewSweep({}, filePath);

    expect(summary.checked).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.imported).toBe(0);
    expect(summary.stillInReview).toBe(1);
    expect(importVerified).not.toHaveBeenCalled();

    const content = await readFile(filePath, 'utf8');
    expect(content).toContain('tmdb:270429');
  });

  it('handles a missing review file', async () => {
    const summary = await service.runReviewSweep(
      {},
      join(tmpdir(), 'does-not-exist-import-review.md'),
    );

    expect(summary.total).toBe(0);
    expect(summary.candidates).toBe(0);
    expect(summary.imported).toBe(0);
    expect(summary.failed).toBe(0);
    expect(summary.stillInReview).toBe(0);
    expect(fetchSeriesDetailsWithCredits).not.toHaveBeenCalled();
  });
});
