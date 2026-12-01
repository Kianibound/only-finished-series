import Link from 'next/link';
import { redirect } from 'next/navigation';
import { fetchRandomSeriesServer } from '@/lib/random-server';
import type { SeriesSummary } from '@/lib/series-api';
import { buildSeriesSlugFromSeries } from '@/lib/series-slug';

export const instant = false;

interface RandomPageProps {
  searchParams: Promise<{
    genre?: string | string[];
    type?: string | string[];
    minRating?: string | string[];
  }>;
}

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseRating(value: string | undefined): number | undefined {
  if (!value) {
    return undefined;
  }

  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : undefined;
}

export default async function RandomPage({ searchParams }: RandomPageProps) {
  const params = await searchParams;

  let series: SeriesSummary | null = null;
  let failed = false;

  try {
    series = await fetchRandomSeriesServer({
      genre: single(params.genre),
      type: single(params.type),
      minRating: parseRating(single(params.minRating)),
    });
  } catch {
    failed = true;
  }

  if (!series) {
    return (
      <main className="flex min-h-screen items-center justify-center px-6">
        <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 text-center">
          <h1 className="text-2xl font-bold">
            {failed
              ? 'Could not pick a random series.'
              : 'No series match these filters.'}
          </h1>
          <p className="mt-3 text-sm text-zinc-400">
            Try removing a filter or browse the full catalogue.
          </p>
          <Link
            href="/"
            className="mt-6 inline-block rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500"
          >
            Back to all series
          </Link>
        </section>
      </main>
    );
  }

  redirect(
    `/series/${buildSeriesSlugFromSeries(
      series.originalTitle,
      series.title,
      series.tmdbId,
    )}`,
  );
}
