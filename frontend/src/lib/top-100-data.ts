import { cacheLife } from 'next/cache';
import type { Top100Response } from './series-api';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

/**
 * Both Top 100 lists, fetched server-side and cached like the detail
 * page ('use cache' + cacheLife('hours')): rankings move slowly, so
 * the page renders from cache and tab switches never refetch.
 * Returns null when the API is unreachable so the page can show an
 * honest error state instead of crashing.
 */
export async function fetchTop100(): Promise<Top100Response | null> {
  'use cache';
  cacheLife('hours');

  try {
    const response = await fetch(`${API_URL}/series/top-100`);

    if (!response.ok) {
      return null;
    }

    return (await response.json()) as Top100Response;
  } catch {
    return null;
  }
}
