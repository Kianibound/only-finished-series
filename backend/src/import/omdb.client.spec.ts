import { ConfigService } from '@nestjs/config';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OmdbClient } from './omdb.client';

async function budgetPath(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'omdb-budget-'));
  return join(dir, 'omdb-budget.json');
}

function omdbResponse(): Response {
  return new Response(
    JSON.stringify({
      Response: 'True',
      Title: 'Breaking Bad',
      Year: '2008–2013',
      totalSeasons: '5',
    }),
    { status: 200 },
  );
}

describe('OmdbClient daily budget', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stops calling OMDb once the daily budget is spent', async () => {
    const fetchMock = vi.fn().mockImplementation(() => omdbResponse());
    vi.stubGlobal('fetch', fetchMock);

    const client = new OmdbClient(
      new ConfigService({
        OMDB_API_KEY: 'test-key',
        OMDB_DAILY_BUDGET: '2',
        OMDB_BUDGET_PATH: await budgetPath(),
      }),
    );

    expect((await client.lookup('Breaking Bad')).found).toBe(true);
    expect((await client.lookupByImdbId('tt0903747')).found).toBe(true);

    const skipped = await client.lookup('Breaking Bad');
    expect(skipped.found).toBe(false);
    expect(skipped.error).toBe('OMDb daily budget exhausted');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('never calls OMDb when the budget is 0', async () => {
    const fetchMock = vi.fn().mockImplementation(() => omdbResponse());
    vi.stubGlobal('fetch', fetchMock);

    const client = new OmdbClient(
      new ConfigService({
        OMDB_API_KEY: 'test-key',
        OMDB_DAILY_BUDGET: '0',
        OMDB_BUDGET_PATH: await budgetPath(),
      }),
    );

    expect((await client.lookup('Breaking Bad')).found).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
