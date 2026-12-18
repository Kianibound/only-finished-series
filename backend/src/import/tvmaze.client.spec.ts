import { afterEach, describe, expect, it, vi } from 'vitest';
import { TvmazeClient } from './tvmaze.client';

describe('TvmazeClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('caps a huge Retry-After instead of parking verification', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('slow down', {
          status: 429,
          headers: { 'retry-after': '3600' },
        }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers();

    const client = new TvmazeClient();
    const lookup = client.lookupByTitle('Some Show', 2020);

    await vi.advanceTimersByTimeAsync(9_999);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    await expect(lookup).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
