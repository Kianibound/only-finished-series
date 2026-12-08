import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TmdbClient } from './tmdb.client';

function configService(apiKey: string): ConfigService {
  return {
    get: vi.fn((name: string) =>
      name === 'TMDB_API_KEY' ? apiKey : undefined,
    ),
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
    const items = await client.fetchRecentlyEndedSeries('2026-11-24', 2);

    expect(items.map((item) => item.id)).toEqual([1, 2]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.pathname).toBe('/3/discover/tv');
    expect(url.searchParams.get('with_status')).toBe('3');
    expect(url.searchParams.get('air_date.gte')).toBe('2026-11-24');
    expect(url.searchParams.get('sort_by')).toBe('popularity.desc');
    expect(url.searchParams.get('page')).toBe('1');
    expect(url.searchParams.get('api_key')).toBe('test-key');
  });

  it('fetches recently canceled series with the air-date window', async () => {
    const fetchMock = discoverPageMock();
    vi.stubGlobal('fetch', fetchMock);

    const client = new TmdbClient(configService('test-key'));
    const items = await client.fetchRecentlyCanceledSeries('2026-11-24', 2);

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
