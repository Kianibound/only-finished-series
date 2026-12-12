import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import type { ImportVerificationService } from '../import/import.verification.service';
import type { TmdbClient } from '../import/tmdb.client';
import { CreateReportDto } from './dto/create-report.dto';
import { ReportRateLimiter } from './report-rate-limiter';
import { ReportsService } from './reports.service';

describe('CreateReportDto', () => {
  async function errorsFor(payload: Record<string, unknown>) {
    const dto = plainToInstance(CreateReportDto, payload);
    const errors = await validate(dto);
    return { dto, properties: errors.map((error) => error.property) };
  }

  it('accepts a reason and normalizes the email', async () => {
    const { dto, properties } = await errorsFor({
      tmdbId: 1396,
      reason: 'MORE_SEASONS_COMING',
      email: '  Guest@Example.COM ',
    });

    expect(properties).toEqual([]);
    expect(dto.email).toBe('guest@example.com');
  });

  it('rejects an unknown reason', async () => {
    const { properties } = await errorsFor({
      tmdbId: 1396,
      reason: 'STILL_GOING',
      email: 'guest@example.com',
    });

    expect(properties).toContain('reason');
  });

  it('rejects a missing reason', async () => {
    const { properties } = await errorsFor({
      tmdbId: 1396,
      email: 'guest@example.com',
    });

    expect(properties).toContain('reason');
  });

  it('rejects a malformed email', async () => {
    const { properties } = await errorsFor({
      tmdbId: 1396,
      reason: 'OTHER',
      email: 'not-an-email',
    });

    expect(properties).toContain('email');
  });

  it('allows omitting the email (the service requires it for guests)', async () => {
    const { properties } = await errorsFor({
      tmdbId: 1396,
      reason: 'STATUS_TBD',
    });

    expect(properties).toEqual([]);
  });
});

describe('ReportsService', () => {
  const seriesFindUnique = vi.fn();
  const reportFindFirst = vi.fn();
  const reportFindUnique = vi.fn();
  const reportCreate = vi.fn();
  const reportFindMany = vi.fn();
  const reportCount = vi.fn();
  const transaction = vi.fn(async (operations: unknown[]) =>
    Promise.all(operations),
  );
  const fetchDetails = vi.fn();
  const assess = vi.fn();

  const prisma = {
    $transaction: transaction,
    series: { findUnique: seriesFindUnique },
    seriesReport: {
      findFirst: reportFindFirst,
      findUnique: reportFindUnique,
      create: reportCreate,
      findMany: reportFindMany,
      count: reportCount,
      update: vi.fn(),
    },
  } as unknown as PrismaService;

  const tmdbClient = {
    fetchSeriesDetailsWithCredits: fetchDetails,
  } as unknown as TmdbClient;

  const verificationService = {
    assess,
  } as unknown as ImportVerificationService;

  let service: ReportsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ReportsService(
      prisma,
      new ReportRateLimiter(),
      tmdbClient,
      verificationService,
    );
    seriesFindUnique.mockResolvedValue({ id: 42, hidden: false });
    reportFindFirst.mockResolvedValue(null);
    reportCreate.mockResolvedValue({ id: 5 });
    // Auto-verification stays inconclusive unless a test says otherwise.
    fetchDetails.mockResolvedValue({
      id: 1396,
      name: 'Breaking Bad',
      number_of_seasons: 5,
      number_of_episodes: 62,
      first_air_date: '2008-01-20',
      status: 'Ended',
      external_ids: { imdb_id: null, tvdb_id: null },
    });
    assess.mockResolvedValue({
      assessment: { endedVerdict: 'ended', matchType: 'exact-id' },
    });
  });

  it('stores a guest report with reason and normalized email', async () => {
    const result = await service.create(
      { userId: null, accountEmail: null },
      {
        tmdbId: 1396,
        reason: 'NEW_EPISODES_AIRING',
        email: 'Guest@Example.com',
      },
      '203.0.113.7',
    );

    expect(result).toEqual({ outcome: 'submitted' });
    expect(reportCreate).toHaveBeenCalledWith({
      data: {
        userId: null,
        tmdbId: 1396,
        reason: 'NEW_EPISODES_AIRING',
        email: 'guest@example.com',
      },
      select: { id: true },
    });
  });

  it('requires an email from guests', async () => {
    await expect(
      service.create(
        { userId: null, accountEmail: null },
        { tmdbId: 1396, reason: 'OTHER' },
        '203.0.113.7',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(reportCreate).not.toHaveBeenCalled();
  });

  it('defaults a logged-in reporter to the account email', async () => {
    await service.create(
      { userId: 7, accountEmail: 'User@Example.com' },
      { tmdbId: 1396, reason: 'CANCELED_NOT_ENDED' },
    );

    expect(reportCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          userId: 7,
          tmdbId: 1396,
          reason: 'CANCELED_NOT_ENDED',
          email: 'user@example.com',
        },
      }),
    );
  });

  it('accepts a provided email from a logged-in reporter', async () => {
    await service.create(
      { userId: 7, accountEmail: 'user@example.com' },
      { tmdbId: 1396, reason: 'OTHER', email: 'other@example.com' },
    );

    expect(reportCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ email: 'other@example.com' }),
      }),
    );
  });

  it('returns already-reported for a second guest report with the same email', async () => {
    reportFindFirst.mockResolvedValue({ id: 5 });

    const result = await service.create(
      { userId: null, accountEmail: null },
      { tmdbId: 1396, reason: 'OTHER', email: 'guest@example.com' },
      '203.0.113.7',
    );

    expect(result).toEqual({ outcome: 'already-reported' });
    expect(reportFindFirst).toHaveBeenCalledWith({
      where: { tmdbId: 1396, OR: [{ email: 'guest@example.com' }] },
      select: { id: true },
    });
    expect(reportCreate).not.toHaveBeenCalled();
  });

  it('checks both email and account for logged-in uniqueness', async () => {
    reportFindFirst.mockResolvedValue({ id: 5 });

    const result = await service.create(
      { userId: 7, accountEmail: 'user@example.com' },
      { tmdbId: 1396, reason: 'OTHER', email: 'other@example.com' },
    );

    expect(result).toEqual({ outcome: 'already-reported' });
    expect(reportFindFirst).toHaveBeenCalledWith({
      where: {
        tmdbId: 1396,
        OR: [{ email: 'other@example.com' }, { userId: 7 }],
      },
      select: { id: true },
    });
  });

  it('maps a unique-index race to already-reported', async () => {
    reportCreate.mockRejectedValue({ code: 'P2002' });

    const result = await service.create(
      { userId: null, accountEmail: null },
      { tmdbId: 1396, reason: 'OTHER', email: 'guest@example.com' },
      '203.0.113.7',
    );

    expect(result).toEqual({ outcome: 'already-reported' });
  });

  it('rate-limits guests by IP after 5 reports a day', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await service.create(
        { userId: null, accountEmail: null },
        {
          tmdbId: 1000 + attempt,
          reason: 'OTHER',
          email: `guest${attempt}@example.com`,
        },
        '203.0.113.7',
      );
    }

    await expect(
      service.create(
        { userId: null, accountEmail: null },
        { tmdbId: 2000, reason: 'OTHER', email: 'guest9@example.com' },
        '203.0.113.7',
      ),
    ).rejects.toMatchObject({ status: 429 });
  });

  it('returns reason and email (guest reporter) in the admin list', async () => {
    const createdAt = new Date('2026-12-12T10:00:00.000Z');
    reportFindMany.mockResolvedValue([
      {
        id: 5,
        tmdbId: 1396,
        reason: 'MORE_SEASONS_COMING',
        email: 'guest@example.com',
        status: 'PENDING',
        autoVerdict: 'INCONCLUSIVE',
        createdAt,
        resolvedAt: null,
        series: {
          tmdbId: 1396,
          title: 'Breaking Bad',
          originalTitle: 'Breaking Bad',
          posterPath: null,
          status: 'ENDED',
          hidden: false,
        },
        user: null,
      },
      {
        id: 6,
        tmdbId: 1668,
        reason: 'OTHER',
        email: 'user@example.com',
        status: 'PENDING',
        autoVerdict: 'CONFIRMED',
        createdAt,
        resolvedAt: null,
        series: {
          tmdbId: 1668,
          title: 'Friends',
          originalTitle: 'Friends',
          posterPath: null,
          status: 'ENDED',
          hidden: false,
        },
        user: { id: 7, name: 'Kia', email: 'account@example.com' },
      },
    ]);
    reportCount
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0);

    const result = await service.listForAdmin({});

    expect(reportFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({ reason: true, email: true }),
      }),
    );
    expect(result.items[0]).toMatchObject({
      reason: 'MORE_SEASONS_COMING',
      email: 'guest@example.com',
      reporter: { id: null, name: null, email: 'guest@example.com' },
    });
    expect(result.items[1]).toMatchObject({
      reason: 'OTHER',
      email: 'user@example.com',
      reporter: { id: 7, name: 'Kia', email: 'user@example.com' },
    });
    expect(result.counts).toEqual({ pending: 2, confirmed: 0, dismissed: 0 });
  });
});
