import type { RandomSeriesParams } from './series-api';
import type { SeriesSummary } from './series-api';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

export async function fetchRandomSeriesServer(
  params: RandomSeriesParams = {},
): Promise<SeriesSummary | null> {
  const search = new URLSearchParams();

  if (params.genre) {
    search.set('genre', params.genre);
  }

  if (params.type) {
    search.set('type', params.type);
  }

  if (params.minRating !== undefined) {
    search.set('minRating', String(params.minRating));
  }

  const response = await fetch(
    `${API_URL}/series/random?${search.toString()}`,
    { cache: 'no-store' },
  );

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error('Could not pick a random series');
  }

  return (await response.json()) as SeriesSummary;
}
