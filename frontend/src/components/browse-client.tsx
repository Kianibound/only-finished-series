'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { SeriesLinkCard } from '@/components/series-link-card';
import { TmdbAttribution } from '@/components/tmdb-attribution';
import { getBrowseCategory, type BrowseCategory } from '@/lib/home-categories';
import {
  fetchSeries,
  type SeriesListParams,
  type SeriesSummary,
} from '@/lib/series-api';

const PAGE_LIMIT = 20;

function categoryParams(
  category: BrowseCategory,
  threshold: number,
): SeriesListParams {
  return category.ratingChips
    ? { ...category.params, minRating: threshold }
    : category.params;
}

export function BrowseClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const categoryKey = searchParams.get('category') ?? 'popular';
  const category = getBrowseCategory(categoryKey);
  const requestedThreshold = Number(searchParams.get('minRating'));
  const threshold = category.ratingChips?.includes(requestedThreshold)
    ? requestedThreshold
    : (category.params.minRating ?? 8);
  const title = category.ratingChips ? `Rating ${threshold}+` : category.title;

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const requestTokenRef = useRef(0);
  const loadingMoreRef = useRef(false);

  const [series, setSeries] = useState<SeriesSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = requestTokenRef.current + 1;
    requestTokenRef.current = token;

    async function loadInitialPage() {
      loadingMoreRef.current = false;
      setLoading(true);
      setLoadingMore(false);
      setError(null);
      setSeries([]);
      setTotal(0);
      setPage(1);
      setTotalPages(0);

      const activeCategory = getBrowseCategory(categoryKey);
      const activeThreshold = activeCategory.ratingChips?.includes(
        requestedThreshold,
      )
        ? requestedThreshold
        : (activeCategory.params.minRating ?? 8);

      try {
        const result = await fetchSeries({
          ...categoryParams(activeCategory, activeThreshold),
          page: 1,
          limit: PAGE_LIMIT,
        });

        if (token !== requestTokenRef.current) {
          return;
        }

        setSeries(result.items);
        setTotal(result.total);
        setPage(result.page);
        setTotalPages(result.totalPages);
      } catch {
        if (token === requestTokenRef.current) {
          setError('Could not load this category. Please try again.');
        }
      } finally {
        if (token === requestTokenRef.current) {
          setLoading(false);
        }
      }
    }

    void loadInitialPage();
  }, [categoryKey, requestedThreshold]);

  useEffect(() => {
    const sentinel = sentinelRef.current;

    if (
      !sentinel ||
      loading ||
      loadingMoreRef.current ||
      series.length === 0 ||
      page >= totalPages
    ) {
      return;
    }

    let cancelled = false;
    const token = requestTokenRef.current;

    async function loadMore() {
      if (loadingMoreRef.current) {
        return;
      }

      loadingMoreRef.current = true;
      setLoadingMore(true);
      setError(null);

      const activeCategory = getBrowseCategory(categoryKey);
      const activeThreshold = activeCategory.ratingChips?.includes(
        requestedThreshold,
      )
        ? requestedThreshold
        : (activeCategory.params.minRating ?? 8);

      try {
        const result = await fetchSeries({
          ...categoryParams(activeCategory, activeThreshold),
          page: page + 1,
          limit: PAGE_LIMIT,
        });

        if (cancelled || token !== requestTokenRef.current) {
          return;
        }

        setSeries((current) => {
          const byId = new Map(
            current.map((item) => [item.tmdbId, item] as const),
          );

          for (const item of result.items) {
            byId.set(item.tmdbId, item);
          }

          return [...byId.values()];
        });
        setTotal(result.total);

        if (result.items.length === 0) {
          setPage(result.page);
          setTotalPages(result.page);
        } else {
          setPage(result.page);
          setTotalPages(result.totalPages);
        }
      } catch {
        if (!cancelled && token === requestTokenRef.current) {
          setError('Could not load more series. Please try again.');
        }
      } finally {
        loadingMoreRef.current = false;

        if (!cancelled && token === requestTokenRef.current) {
          setLoadingMore(false);
        }
      }
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMore();
        }
      },
      { rootMargin: '500px 0px' },
    );

    observer.observe(sentinel);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [
    categoryKey,
    loading,
    page,
    requestedThreshold,
    series.length,
    totalPages,
  ]);

  function selectThreshold(value: number) {
    const params = new URLSearchParams(searchParams.toString());
    params.set('category', category.key);
    params.set('minRating', String(value));
    router.replace(`/browse?${params.toString()}`, { scroll: false });
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-800">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <Link href="/" className="text-lg font-bold tracking-tight">
            Finished Series
          </Link>
          <Link
            href="/"
            className="text-sm text-zinc-400 transition hover:text-zinc-200"
          >
            Home
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8">
        <section className="max-w-3xl">
          <p className="mb-2 text-sm font-medium tracking-wide text-emerald-400">
            Browse
          </p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {title}
          </h1>
          <p className="mt-3 text-sm text-zinc-400">{category.description}</p>
        </section>

        {category.ratingChips ? (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="text-sm text-zinc-400">Minimum rating:</span>
            {category.ratingChips.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => selectThreshold(value)}
                aria-pressed={value === threshold}
                className={
                  value === threshold
                    ? 'rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white'
                    : 'rounded-lg border border-zinc-700 px-3 py-1.5 text-sm text-zinc-300 transition hover:border-emerald-500'
                }
              >
                {value}+
              </button>
            ))}
          </div>
        ) : null}

        <div className="mt-6 flex items-center justify-between gap-3">
          <p className="text-sm text-zinc-400">
            {loading ? 'Loading series…' : `${total.toLocaleString()} series`}
          </p>
        </div>

        {error ? (
          <p
            className="mt-4 rounded-xl border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-300"
            role="alert"
          >
            {error}
          </p>
        ) : null}

        {loading ? (
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 10 }, (_, index) => (
              <div
                key={index}
                className="aspect-[2/3] animate-pulse rounded-xl border border-zinc-800 bg-zinc-900"
              />
            ))}
          </div>
        ) : series.length > 0 ? (
          <>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {series.map((item) => (
                <SeriesLinkCard key={item.tmdbId} series={item} />
              ))}
            </div>

            <div ref={sentinelRef} aria-hidden="true" className="h-1" />

            {loadingMore ? (
              <p className="mt-6 text-center text-sm text-zinc-400">
                Loading more series…
              </p>
            ) : null}

            {!loadingMore && page >= totalPages && totalPages > 0 ? (
              <p className="mt-6 text-center text-sm text-zinc-500">
                You have reached the end.
              </p>
            ) : null}
          </>
        ) : !error ? (
          <div className="mt-10 rounded-2xl border border-zinc-800 bg-zinc-900/40 px-6 py-12 text-center">
            <h2 className="text-lg font-semibold">No series found</h2>
            <p className="mt-2 text-sm text-zinc-400">
              There are no series in this category.
            </p>
            <Link
              href="/"
              className="mt-4 inline-block rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500"
            >
              Back to home
            </Link>
          </div>
        ) : null}
      </main>

      <TmdbAttribution />
    </div>
  );
}
