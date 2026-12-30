import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../database/prisma.service';
import type { SpamFilterService } from '../comments/spam-filter.service';
import type { TurnstileService } from '../common/turnstile.service';
import type { ImportService } from '../import/import.service';
import type { ImportVerificationService } from '../import/import.verification.service';
import type { TmdbClient } from '../import/tmdb.client';
import type { MailService } from '../mail/mail.service';
import type { SuggestionRateLimiter } from './suggestion-rate-limiter';
import { SuggestionsService } from './suggestions.service';

interface SuggestionRow {
  id: number;
  nameNormalized: string;
  nameTitle: string;
  tmdbRef: string | null;
  endYear: number | null;
  email: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  resolvedTmdbId: number | null;
  importedAt: Date | null;
  reviewedAt: Date | null;
  ip: string | null;
  createdAt: Date;
  updatedAt: Date;
}

function makeRow(overrides: Partial<SuggestionRow>): SuggestionRow {
  return {
    id: 1,
    nameNormalized: 'the killing',
    nameTitle: 'The Killing',
    tmdbRef: null,
    endYear: null,
    email: 'a@example.com',
    status: 'PENDING',
    resolvedTmdbId: null,
    importedAt: null,
    reviewedAt: null,
    ip: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  };
}

type Where = Record<string, unknown>;

function matchesWhere(row: SuggestionRow, where: Where = {}): boolean {
  for (const [key, condition] of Object.entries(where)) {
    if (key === 'OR') {
      const options = condition as Where[];
      if (!options.some((option) => matchesWhere(row, option))) {
        return false;
      }
      continue;
    }

    const value = row[key as keyof SuggestionRow];

    if (condition !== null && typeof condition === 'object') {
      const filter = condition as { in?: unknown[]; not?: unknown };
      if (filter.in && !filter.in.includes(value)) {
        return false;
      }
      if ('not' in filter && value === filter.not) {
        return false;
      }
      continue;
    }

    if (value !== condition) {
      return false;
    }
  }

  return true;
}

describe('SuggestionsService pending/approved/rejected separation', () => {
  let rows: SuggestionRow[];
  let libraryTmdbIds: Set<number>;
  const fetchSeriesDetailsWithCredits = vi.fn();
  const searchSeriesByTitle = vi.fn();
  const assess = vi.fn();
  const importVerified = vi.fn();
  const runForcedImport = vi.fn();

  function makeService(): SuggestionsService {
    const prisma = {
      seriesSuggestion: {
        findMany: vi.fn(({ where }: { where?: Where } = {}) =>
          Promise.resolve(
            rows
              .filter((row) => matchesWhere(row, where))
              .sort((a, b) => a.id - b.id),
          ),
        ),
        findUnique: vi.fn(({ where }: { where: { id: number } }) =>
          Promise.resolve(rows.find((row) => row.id === where.id) ?? null),
        ),
        create: vi.fn(({ data }: { data: Partial<SuggestionRow> }) => {
          const row = makeRow({
            ...data,
            id: Math.max(0, ...rows.map((item) => item.id)) + 1,
          });
          rows.push(row);
          return Promise.resolve(row);
        }),
        updateMany: vi.fn(
          ({ where, data }: { where: Where; data: Partial<SuggestionRow> }) => {
            let count = 0;
            for (const row of rows) {
              if (matchesWhere(row, where)) {
                Object.assign(row, data);
                count += 1;
              }
            }
            return Promise.resolve({ count });
          },
        ),
        count: vi.fn(({ where }: { where?: Where } = {}) =>
          Promise.resolve(
            rows.filter((row) => matchesWhere(row, where)).length,
          ),
        ),
      },
      series: {
        findUnique: vi.fn(({ where }: { where: { tmdbId: number } }) =>
          Promise.resolve(
            libraryTmdbIds.has(where.tmdbId)
              ? {
                  tmdbId: where.tmdbId,
                  title: 'The Killing',
                  originalTitle: 'The Killing',
                  persianTitle: null,
                  posterPath: null,
                  lastAirYear: 2014,
                  voteAverage: 7.8,
                  credits: [],
                }
              : null,
          ),
        ),
        findMany: vi.fn(
          ({ where }: { where?: { tmdbId?: { in: number[] } } } = {}) =>
            Promise.resolve(
              where?.tmdbId
                ? where.tmdbId.in
                    .filter((tmdbId) => libraryTmdbIds.has(tmdbId))
                    .map((tmdbId) => ({ tmdbId }))
                : [],
            ),
        ),
      },
      $transaction: vi.fn((operations: Array<Promise<unknown>>) =>
        Promise.all(operations),
      ),
    } as unknown as PrismaService;

    return new SuggestionsService(
      prisma,
      { assertAllowed: vi.fn() } as unknown as SuggestionRateLimiter,
      { assertHuman: vi.fn() } as unknown as SpamFilterService,
      {
        assertValid: vi.fn().mockResolvedValue(undefined),
      } as unknown as TurnstileService,
      {
        fetchSeriesDetailsWithCredits,
        searchSeriesByTitle,
      } as unknown as TmdbClient,
      { assess } as unknown as ImportVerificationService,
      {
        importVerified,
        runForcedImport,
      } as unknown as ImportService,
      { get: vi.fn().mockReturnValue(undefined) } as unknown as ConfigService,
      {
        sendMail: vi.fn().mockResolvedValue(undefined),
      } as unknown as MailService,
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    rows = [];
    libraryTmdbIds = new Set();
  });

  it('auto-approve leaves Pending: the row ends APPROVED only', async () => {
    fetchSeriesDetailsWithCredits.mockResolvedValue({
      id: 31724,
      name: 'The Killing',
      original_name: 'The Killing',
      overview: '',
      status: 'Ended',
      type: 'Scripted',
      first_air_date: '2011-04-03',
      last_air_date: '2014-08-01',
      number_of_seasons: 4,
      number_of_episodes: 44,
      episode_run_time: [45],
      vote_average: 7.8,
      vote_count: 900,
      poster_path: null,
      backdrop_path: null,
      genres: [],
      networks: [],
      seasons: [],
      created_by: [],
      credits: { id: 31724, cast: [], crew: [] },
      videos: { id: 31724, results: [] },
    });
    assess.mockResolvedValue({
      assessment: {
        endedVerdict: 'confirmed-finished',
        matchType: 'exact-id',
        sources: ['TMDB', 'TVmaze'],
      },
    });
    importVerified.mockResolvedValue({ imported: true, id: 1 });

    const service = makeService();
    const result = await service.create(
      {
        name: 'The Killing',
        tmdbRef: 'https://www.themoviedb.org/tv/31724',
        email: 'a@example.com',
      },
      undefined,
    );

    expect(result).toEqual({ outcome: 'submitted' });
    await vi.waitFor(() => {
      expect(rows[0]?.status).toBe('APPROVED');
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.resolvedTmdbId).toBe(31724);
    expect(rows[0]?.importedAt).not.toBeNull();
  });

  it('manual approve and reject each leave Pending exactly once', async () => {
    rows = [
      makeRow({ id: 1, resolvedTmdbId: 31724 }),
      makeRow({
        id: 2,
        nameNormalized: 'some show',
        nameTitle: 'Some Show',
      }),
    ];
    runForcedImport.mockResolvedValue({ imported: 1 });

    const service = makeService();
    await expect(service.approve(1)).resolves.toEqual({
      success: true,
      tmdbId: 31724,
    });
    await expect(service.reject(2)).resolves.toEqual({ success: true });
    // Duplicate actions are idempotent, not a second decision.
    await expect(service.approve(1)).resolves.toEqual({
      success: true,
      tmdbId: 31724,
    });
    await expect(service.reject(2)).resolves.toEqual({ success: true });

    expect(rows.map((row) => row.status)).toEqual(['APPROVED', 'REJECTED']);
    expect(runForcedImport).toHaveBeenCalledTimes(1);
  });

  it('re-submitting an approved or rejected series creates no new Pending row', async () => {
    rows = [
      makeRow({ id: 1, status: 'REJECTED', reviewedAt: new Date() }),
      makeRow({
        id: 2,
        nameNormalized: 'dark',
        nameTitle: 'Dark',
        status: 'APPROVED',
        resolvedTmdbId: 70523,
        importedAt: new Date(),
      }),
    ];
    libraryTmdbIds = new Set([70523]);

    const service = makeService();
    await expect(
      service.create(
        { name: 'The Killing', email: 'b@example.com' },
        undefined,
      ),
    ).resolves.toEqual({ outcome: 'already-suggested' });
    const dark = await service.create(
      { name: 'Dark', email: 'b@example.com' },
      undefined,
    );
    expect(dark.outcome).toBe('duplicate');
    expect(rows).toHaveLength(2);
    expect(rows.some((row) => row.status === 'PENDING')).toBe(false);
  });

  it('admin list reconciles stuck rows: approved/rejected never stay in Pending', async () => {
    const decidedAt = new Date('2026-12-10T00:00:00Z');
    rows = [
      // Approved sibling + stuck pending copy.
      makeRow({
        id: 1,
        status: 'APPROVED',
        resolvedTmdbId: 31724,
        importedAt: decidedAt,
        reviewedAt: decidedAt,
      }),
      makeRow({ id: 2 }),
      // Rejected sibling + stuck pending copy.
      makeRow({
        id: 3,
        nameNormalized: 'some show',
        nameTitle: 'Some Show',
        status: 'REJECTED',
        reviewedAt: decidedAt,
      }),
      makeRow({
        id: 4,
        nameNormalized: 'some show',
        nameTitle: 'Some Show',
      }),
      // Pending but already imported by another route.
      makeRow({
        id: 5,
        nameNormalized: 'imported elsewhere',
        nameTitle: 'Imported Elsewhere',
        resolvedTmdbId: 999,
      }),
      // Genuinely undecided: must stay pending.
      makeRow({
        id: 6,
        nameNormalized: 'still open',
        nameTitle: 'Still Open',
      }),
    ];
    libraryTmdbIds = new Set([999]);

    const service = makeService();
    const pending = await service.listForAdmin({ status: 'pending' });

    expect(pending.items.map((item) => item.id)).toEqual([6]);
    expect(pending.counts).toEqual({ pending: 1, approved: 3, rejected: 2 });
    expect(rows.find((row) => row.id === 2)).toMatchObject({
      status: 'APPROVED',
      resolvedTmdbId: 31724,
      importedAt: decidedAt,
    });
    expect(rows.find((row) => row.id === 4)).toMatchObject({
      status: 'REJECTED',
      reviewedAt: decidedAt,
    });
    expect(rows.find((row) => row.id === 5)?.status).toBe('APPROVED');

    // Idempotent: a second list changes nothing.
    const again = await service.listForAdmin({ status: 'pending' });
    expect(again.counts).toEqual({ pending: 1, approved: 3, rejected: 2 });
  });

  it('approving a stuck pending copy does not import a second time', async () => {
    rows = [
      makeRow({
        id: 1,
        status: 'APPROVED',
        resolvedTmdbId: 31724,
        importedAt: new Date(),
      }),
      makeRow({ id: 2 }),
    ];

    const service = makeService();
    await expect(service.approve(2)).resolves.toEqual({
      success: true,
      tmdbId: 31724,
    });
    expect(rows[1]?.status).toBe('APPROVED');
    expect(runForcedImport).not.toHaveBeenCalled();
  });
});
