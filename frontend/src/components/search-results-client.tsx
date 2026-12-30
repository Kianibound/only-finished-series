'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Filters } from '@/components/filters';
import { SeriesLinkCard } from '@/components/series-link-card';
import { SiteHeader } from '@/components/site-header';
import { TmdbAttribution } from '@/components/tmdb-attribution';
import {
  fetchGenres,
  fetchSeries,
  type Genre,
  type SeriesSummary,
} from '@/lib/series-api';
import { useOptimisticSearchParams } from '@/lib/use-optimistic-search-params';
import { Card, MutedText, buttonClasses } from '@/components/ui';

function numberParam(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }

  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : undefined;
}

/**
 * Search results honor the same filter params as home/browse
 * (genre/network/type/year/minRating/sort) and show the same filter
 * controls, so arriving here from a filtered home page — or refining
 * here — never silently resets the filters. All state lives in the
 * URL (optimistically, see useOptimisticSearchParams), so Back and
 * refresh preserve it.
 */
export function SearchResultsClient() {
  const { params, updateParams } = useOptimisticSearchParams();
  const query = (params.get('q') ?? '').trim();
  const genre = params.get('genre') ?? '';
  const network = params.get('network') ?? '';
  const type = params.get('type') ?? '';
  const year = params.get('year') ?? '';
  const minRating = params.get('minRating') ?? '';
  const sort = params.get('sort') ?? '';
  const filterKey = [query, genre, network, type, year, minRating, sort].join(
    '|',
  );

  const [genres, setGenres] = useState<Genre[]>([]);
  const [items, setItems] = useState<SeriesSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(query !== '');
  const [error, setError] = useState<string | null>(null);
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey);

  // When the query or any filter changes, reset the results state
  // during render (React's documented "adjusting state when a prop
  // changes" pattern): stale results clear immediately and loading
  // restarts, with no cascading render from a setState-in-effect.
  if (prevFilterKey !== filterKey) {
    setPrevFilterKey(filterKey);
    setItems([]);
    setTotal(0);
    setError(null);
    setLoading(query !== '');
  }

  useEffect(() => {
    let cancelled = false;

    fetchGenres()
      .then((genreList) => {
        if (!cancelled) {
          setGenres(genreList);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGenres([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!query) {
      return;
    }

    let cancelled = false;

    fetchSeries({
      q: query,
      genre: genre || undefined,
      network: network || undefined,
      type: type || undefined,
      year: numberParam(year),
      minRating: numberParam(minRating),
      sort: sort || undefined,
      limit: 50,
      page: 1,
    })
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
  }, [query, genre, network, type, year, minRating, sort]);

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

        <div className="mt-5">
          <Filters
            genre={genre}
            network={network}
            type={type}
            year={year}
            minRating={minRating}
            sort={sort || 'popular'}
            genres={genres}
            onGenreChange={(value) =>
              updateParams({ genre: value || undefined })
            }
            onNetworkChange={(value) =>
              updateParams({ network: value || undefined })
            }
            onTypeChange={(value) => updateParams({ type: value || undefined })}
            onYearChange={(value) => updateParams({ year: value || undefined })}
            onMinRatingChange={(value) =>
              updateParams({ minRating: value || undefined })
            }
            onSortChange={(value) =>
              updateParams({ sort: value === 'popular' ? undefined : value })
            }
            onReset={() =>
              updateParams({
                genre: undefined,
                network: undefined,
                type: undefined,
                year: undefined,
                minRating: undefined,
                sort: undefined,
              })
            }
          />
        </div>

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
              ? `No series match “${query}” with these filters. Try a different title or clear the filters.`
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
