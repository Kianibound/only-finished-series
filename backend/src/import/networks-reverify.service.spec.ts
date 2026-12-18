import { ConfigService } from '@nestjs/config';
import { readFile, writeFile } from 'node:fs/promises';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { mapTmdbSeries } from './import.mapper';
import type { ImportService } from './import.service';
import type { ImportVerificationService } from './import.verification.service';
import { NetworksReverifyService } from './networks-reverify.service';
import type { TmdbClient } from './tmdb.client';

vi.mock('node:fs/promises', () => ({
  readFile: vi.fn(),
  writeFile: vi.fn(),
  appendFile: vi.fn(),
  mkdir: vi.fn(),
  rm: vi.fn(),
}));

vi.mock('./import.mapper', () => ({
  mapTmdbSeries: vi.fn(),
}));

const NOW = new Date('2026-12-04T10:00:00Z');

function coverage(slug = 'netflix') {
  return {
    slug,
    name: 'Netflix',
    tmdbId: 213,
    discoveredEnded: 1,
    discoveredCanceled: 0,
    discovered: 1,
    inDb: 1,
    imported: 0,
    inReview: 0,
    skipped: 0,
    skippedReasons: {},
    reconciled: true,
    finishedAt: NOW.toISOString(),
  };
}

describe('NetworksReverifyService', () => {
  const fetchSeriesByNetwork = vi.fn();
  const fetchSeriesDetails = vi.fn();
  const networkFindUnique = vi.fn();
  const seriesFindMany = vi.fn();
  const probe = vi.fn();
  const importVerified = vi.fn();
  const verify = vi.fn();

  const tmdb = {
    fetchSeriesByNetwork,
    fetchSeriesDetailsWithCredits: fetchSeriesDetails,
  } as unknown as TmdbClient;
  const prisma = {
    network: { findUnique: networkFindUnique },
    series: { findMany: seriesFindMany },
  } as unknown as PrismaService;
  const importService = {
    probeCanceledStatusValue: probe,
    importVerified,
  } as unknown as ImportService;
  const verification = {
    verify,
  } as unknown as ImportVerificationService;

  const service = new NetworksReverifyService(
    tmdb,
    prisma,
    importService,
    verification,
    new ConfigService({ IMPORT_CHECKPOINT_PATH: 'off' }),
  );
  const mapMock = vi.mocked(mapTmdbSeries);
  const readFileMock = vi.mocked(readFile);
  const writeFileMock = vi.mocked(writeFile);

  beforeEach(() => {
    vi.clearAllMocks();
    readFileMock.mockRejectedValue(
      Object.assign(new Error('missing'), { code: 'ENOENT' }),
    );
    writeFileMock.mockResolvedValue(undefined);
    probe.mockResolvedValue({
      ok: true,
      checked: 5,
      statuses: ['Canceled'],
    });
    networkFindUnique.mockResolvedValue({ name: 'Netflix', tmdbId: 213 });
    fetchSeriesByNetwork.mockResolvedValue([]);
    seriesFindMany.mockResolvedValue([]);
    fetchSeriesDetails.mockImplementation(async (tmdbId: number) => ({
      id: tmdbId,
    }));
    mapMock.mockImplementation(
      (details) =>
        ({
          ok: true,
          data: { tmdbId: (details as { id: number }).id },
        }) as never,
    );
    verify.mockResolvedValue({ ok: true, assessment: {} });
    importVerified.mockResolvedValue({ imported: true, id: 1 });
  });

  it('imports only missing series and reconciles the counts', async () => {
    fetchSeriesByNetwork.mockImplementation(
      async (_networkId: number, status: number) =>
        status === 3
          ? [{ id: 1 }, { id: 2 }, { id: 3 }]
          : [{ id: 4 }, { id: 5 }],
    );
    seriesFindMany.mockResolvedValue([{ tmdbId: 1 }, { tmdbId: 2 }]);
    verify.mockImplementation((data: { tmdbId: number }) =>
      Promise.resolve(
        data.tmdbId === 5
          ? { ok: false, issues: [], tvmaze: null, omdb: {}, assessment: {} }
          : { ok: true, assessment: {} },
      ),
    );

    const summary = await service.run({
      networks: ['netflix'],
      now: NOW,
    });
    const result = summary.networks[0];

    expect(result).toMatchObject({
      discovered: 5,
      discoveredEnded: 3,
      discoveredCanceled: 2,
      inDb: 2,
      imported: 2,
      inReview: 1,
      skipped: 0,
      reconciled: true,
    });
    expect(importVerified).toHaveBeenCalledTimes(2);
    expect(summary.complete).toBe(false);
  });

  it('classifies fetch and mapping skips with reasons', async () => {
    fetchSeriesByNetwork.mockImplementation(
      async (_networkId: number, status: number) =>
        status === 3 ? [{ id: 1 }, { id: 2 }] : [],
    );
    fetchSeriesDetails
      .mockRejectedValueOnce(new Error('detail fetch failed'))
      .mockResolvedValueOnce({ id: 2 });
    mapMock.mockReturnValueOnce({
      ok: false,
      tmdbId: 2,
      reason: 'not_ended',
    } as never);

    const summary = await service.run({
      networks: ['netflix'],
      now: NOW,
    });
    const result = summary.networks[0];

    expect(result.skipped).toBe(2);
    expect(result.skippedReasons).toEqual({
      'fetch-failed': 1,
      'map-not_ended': 1,
    });
    expect(result.reconciled).toBe(true);
    expect(importVerified).not.toHaveBeenCalled();
  });

  it('chunks the in-DB comparison', async () => {
    fetchSeriesByNetwork.mockImplementation(
      async (_networkId: number, status: number) =>
        status === 3
          ? Array.from({ length: 501 }, (_, index) => ({ id: index + 1 }))
          : [],
    );
    seriesFindMany.mockImplementation(
      async ({ where }: { where: { tmdbId: { in: number[] } } }) =>
        where.tmdbId.in.map((tmdbId) => ({ tmdbId })),
    );

    const summary = await service.run({
      networks: ['netflix'],
      now: NOW,
    });

    expect(seriesFindMany).toHaveBeenCalledTimes(2);
    expect(summary.networks[0].inDb).toBe(501);
    expect(summary.networks[0].reconciled).toBe(true);
    expect(fetchSeriesDetails).not.toHaveBeenCalled();
  });

  it('runs only the requested network', async () => {
    networkFindUnique.mockResolvedValue({ name: 'HBO', tmdbId: 49 });

    const summary = await service.run({
      networks: ['hbo'],
      now: NOW,
    });

    expect(networkFindUnique).toHaveBeenCalledTimes(1);
    expect(networkFindUnique).toHaveBeenCalledWith({
      where: { slug: 'hbo' },
      select: { name: true, tmdbId: true },
    });
    expect(fetchSeriesByNetwork).toHaveBeenCalledWith(49, 3);
    expect(fetchSeriesByNetwork).toHaveBeenCalledWith(49, 4);
    expect(summary.networks).toHaveLength(1);
  });

  it('resumes from finished networks in the state file', async () => {
    readFileMock.mockResolvedValue(
      JSON.stringify({
        updatedAt: NOW.toISOString(),
        networks: { netflix: coverage() },
      }),
    );
    networkFindUnique.mockImplementation(
      async ({ where }: { where: { slug: string } }) => ({
        name: where.slug,
        tmdbId: 1,
      }),
    );

    const summary = await service.run({ now: NOW });
    const slugs = networkFindUnique.mock.calls.map(
      ([args]) => (args as { where: { slug: string } }).where.slug,
    );

    expect(slugs).not.toContain('netflix');
    expect(slugs).toHaveLength(9);
    expect(summary.networks).toHaveLength(10);
    expect(summary.complete).toBe(true);
  });

  it('writes the state file and a report with the network table', async () => {
    const summary = await service.run({
      networks: ['netflix'],
      now: NOW,
    });
    const paths = writeFileMock.mock.calls.map(([path]) => String(path));
    const reportCall = writeFileMock.mock.calls
      .filter(([path]) =>
        String(path).endsWith('networks-reverify-2026-12-04.md'),
      )
      .at(-1);

    expect(
      paths.some((path) => path.endsWith('networks-reverify-state.json')),
    ).toBe(true);
    expect(reportCall).toBeDefined();
    expect(String(reportCall?.[1])).toContain('| Netflix | 213 |');
    expect(String(reportCall?.[1])).toContain('pending');
    expect(summary.reportPath).toContain('networks-reverify-2026-12-04.md');
  });

  it('aborts when the canceled-status probe fails', async () => {
    probe.mockResolvedValue({ ok: false, checked: 1, statuses: ['Ended'] });

    await expect(
      service.run({ networks: ['netflix'], now: NOW }),
    ).rejects.toThrow('probe failed');
    expect(fetchSeriesByNetwork).not.toHaveBeenCalled();
  });
});
