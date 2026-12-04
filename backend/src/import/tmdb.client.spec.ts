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
