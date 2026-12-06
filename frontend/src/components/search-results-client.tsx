'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { SeriesLinkCard } from '@/components/series-link-card';
import { SiteHeader } from '@/components/site-header';
import { TmdbAttribution } from '@/components/tmdb-attribution';
import { fetchSeries, type SeriesSummary } from '@/lib/series-api';
import { Card, MutedText, buttonClasses } from '@/components/ui';

export function SearchResultsClient() {
  const searchParams = useSearchParams();
  const query = (searchParams.get('q') ?? '').trim();

  const [items, setItems] = useState<SeriesSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!query) {
      setItems([]);
      setTotal(0);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchSeries({ q: query, limit: 50, page: 1 })
      .then((result) => {
        if (!cancelled) {
          setItems(result.items);
          setTotal(result.total);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setItems([]);
          setTotal(0);
          setLoading(false);
          setError('Could not load search results. Please try again.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [query]);

  return (
    <div className="min-h-screen">
      <SiteHeader searchQuery={query} />

      <main className="mx-auto max-w-7xl px-4 py-8">
        <Link
          href="/"
          className={`${buttonClasses('ghost', 'md', 'emerald')} px-3`}
        >
          ← Back to home
        </Link>

        <h1 className="mt-6 text-xl font-bold tracking-tight sm:text-2xl">
          Search results
        </h1>
        <MutedText className="mt-1">
          {loading
            ? `Searching for “${query}”…`
            : `${total.toLocaleString()} ${
                total === 1 ? 'match' : 'matches'
              } for “${query}”`}
        </MutedText>

        {error ? (
          <Card
            tone="danger"
            padding="none"
            className="mt-4 px-4 py-3 text-sm text-red-300"
            role="alert"
          >
            {error}
          </Card>
        ) : null}

        {!loading && !error && items.length > 0 ? (
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {items.map((item) => (
              <SeriesLinkCard key={item.tmdbId} series={item} />
            ))}
          </div>
        ) : !loading && !error ? (
          <MutedText className="mt-4">
            {query
              ? `No series match “${query}”. Try a different title.`
              : 'Type a title in the search bar above to find a series.'}
          </MutedText>
        ) : null}
      </main>

      <div className="pb-24 sm:pb-0">
        <TmdbAttribution />
      </div>
    </div>
  );
}
