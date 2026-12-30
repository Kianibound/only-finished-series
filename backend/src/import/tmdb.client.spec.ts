import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TmdbClient, TmdbForbiddenError } from './tmdb.client';

function configService(apiKey: string, minIntervalMs = '0'): ConfigService {
  return {
    get: vi.fn((name: string) => {
      if (name === 'TMDB_API_KEY') {
        return apiKey;
      }

      if (name === 'TMDB_MIN_REQUEST_INTERVAL_MS') {
        return minIntervalMs;
      }

      return undefined;
    }),
  } as unknown as ConfigService;
}

describe('TmdbClient.fetchSeriesByNetwork', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('pages through every result and dedupes by TMDB id', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            page: 1,
            results: [{ id: 1 }, { id: 2 }],
            total_pages: 2,
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            page: 2,
            results: [{ id: 2 }, { id: 3 }],
            total_pages: 2,
          }),
          { status: 200 },
        ),
      );

    vi.stubGlobal('fetch', fetchMock);

    const client = new TmdbClient(configService('test-key'));
    const items = await client.fetchSeriesByNetwork(213, 3);

    expect(items.map((item) => item.id)).toEqual([1, 2, 3]);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const firstUrl = new URL(String(fetchMock.mock.calls[0][0]));
    expect(firstUrl.pathname).toBe('/3/discover/tv');
    expect(firstUrl.searchParams.get('with_networks')).toBe('213');
    expect(firstUrl.searchParams.get('with_status')).toBe('3');
    expect(firstUrl.searchParams.get('page')).toBe('1');
    expect(firstUrl.searchParams.get('api_key')).toBe('test-key');
  });
});

describe('TmdbClient recently finished discover', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function discoverPageMock() {
    return vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          page: 1,
          results: [{ id: 1 }, { id: 2 }, { id: 3 }],
          total_pages: 1,
        }),
        { status: 200 },
      ),
    );
  }

  it('fetches recently ended series with the air-date window', async () => {
    const fetchMock = discoverPageMock();
    vi.stubGlobal('fetch', fetchMock);

    const client = new TmdbClient(configService('test-key'));
    const items = await client.fetchRecentlyEndedSeries(
      '2026-11-24',
      '2026-12-08',
      2,
    );

    expect(items.map((item) => item.id)).toEqual([1, 2]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.pathname).toBe('/3/discover/tv');
    expect(url.searchParams.get('with_status')).toBe('3');
    expect(url.searchParams.get('air_date.gte')).toBe('2026-11-24');
    expect(url.searchParams.get('air_date.lte')).toBe('2026-12-08');
    expect(url.searchParams.get('sort_by')).toBe('popularity.desc');
    expect(url.searchParams.get('page')).toBe('1');
    expect(url.searchParams.get('api_key')).toBe('test-key');
  });

  it('fetches recently canceled series with the air-date window', async () => {
    const fetchMock = discoverPageMock();
    vi.stubGlobal('fetch', fetchMock);

    const client = new TmdbClient(configService('test-key'));
    const items = await client.fetchRecentlyCanceledSeries(
      '2026-11-24',
      '2026-12-08',
      2,
    );

    expect(items.map((item) => item.id)).toEqual([1, 2]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.pathname).toBe('/3/discover/tv');
    expect(url.searchParams.get('with_status')).toBe('4');
    expect(url.searchParams.get('air_date.gte')).toBe('2026-11-24');
    expect(url.searchParams.get('sort_by')).toBe('popularity.desc');
    expect(url.searchParams.get('page')).toBe('1');
    expect(url.searchParams.get('api_key')).toBe('test-key');
  });
});

describe('TmdbClient pacing and stop errors', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('spaces request starts by the configured minimum interval', async () => {
    const startedAt: number[] = [];
    const fetchMock = vi.fn().mockImplementation(() => {
      startedAt.push(Date.now());
      return Promise.resolve(
        new Response(JSON.stringify({ id: 1 }), { status: 200 }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const client = new TmdbClient(configService('test-key', '40'));
    await Promise.all([
      client.fetchSeriesDetails(1),
      client.fetchSeriesDetails(2),
      client.fetchSeriesDetails(3),
    ]);

    expect(startedAt).toHaveLength(3);
    expect(startedAt[1] - startedAt[0]).toBeGreaterThanOrEqual(30);
    expect(startedAt[2] - startedAt[1]).toBeGreaterThanOrEqual(30);
  });

  it('caps a huge Retry-After instead of parking the run', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('slow down', {
          status: 429,
          headers: { 'retry-after': '3600' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 1 }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers();

    try {
      const client = new TmdbClient(configService('test-key'));
      const request = client.fetchSeriesDetails(1);

      await vi.advanceTimersByTimeAsync(9_999);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(1);
      await expect(request).resolves.toMatchObject({ id: 1 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('throws a typed stop error on 403 without retrying', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response('forbidden', { status: 403 }));
    vi.stubGlobal('fetch', fetchMock);

    const client = new TmdbClient(configService('test-key'));

    await expect(client.fetchSeriesDetails(1)).rejects.toBeInstanceOf(
      TmdbForbiddenError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('TmdbClient good finished discover', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([3, 4] as const)(
    'sweeps status %s at rating >= 7 / votes >= 100, most-voted first',
    async (status) => {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            page: 1,
            results: [{ id: 1 }],
            total_pages: 1,
          }),
          { status: 200 },
        ),
      );
      vi.stubGlobal('fetch', fetchMock);

      const client = new TmdbClient(configService('test-key'));
      const items = await client.fetchGoodFinishedSeries(status);

      expect(items.map((item) => item.id)).toEqual([1]);
      const url = new URL(String(fetchMock.mock.calls[0][0]));
      expect(url.pathname).toBe('/3/discover/tv');
      expect(url.searchParams.get('with_status')).toBe(String(status));
      expect(url.searchParams.get('vote_average.gte')).toBe('7');
      expect(url.searchParams.get('vote_count.gte')).toBe('100');
      expect(url.searchParams.get('sort_by')).toBe('vote_count.desc');
    },
  );
});
