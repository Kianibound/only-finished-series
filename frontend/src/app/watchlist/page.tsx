'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TmdbAttribution } from '@/components/tmdb-attribution';
import { WatchlistCard } from '@/components/watchlist-card';
import { ApiError } from '@/lib/api-client';
import type { SeriesSummary } from '@/lib/series-api';
import { useCurrentUser } from '@/lib/use-current-user';
import { fetchWatchlist, removeFromWatchlist } from '@/lib/watchlist-api';

const PAGE_LIMIT = 20;

export default function WatchlistPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useCurrentUser();
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const requestTokenRef = useRef(0);
  const loadingMoreRef = useRef(false);

  const [series, setSeries] = useState<SeriesSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/auth/login?next=/watchlist');
    }
  }, [authLoading, router, user]);

  useEffect(() => {
    if (!user) {
      return;
    }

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

      try {
        const result = await fetchWatchlist(1, PAGE_LIMIT);

        if (token !== requestTokenRef.current) {
          return;
        }

        setSeries(result.items);
        setTotal(result.total);
        setPage(result.page);
        setTotalPages(result.totalPages);
      } catch (error) {
        if (token !== requestTokenRef.current) {
          return;
        }

        if (error instanceof ApiError && error.status === 401) {
          router.replace('/auth/login?next=/watchlist');
          return;
        }

        setError('Could not load your watchlist. Please try again.');
      } finally {
        if (token === requestTokenRef.current) {
          setLoading(false);
        }
      }
    }

    void loadInitialPage();
  }, [router, user]);

  const loadMore = useCallback(async () => {
    if (
      !user ||
      loading ||
      loadingMoreRef.current ||
      series.length === 0 ||
      page >= totalPages
    ) {
      return;
    }

    const token = requestTokenRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setError(null);

    try {
      const result = await fetchWatchlist(page + 1, PAGE_LIMIT);

      if (token !== requestTokenRef.current) {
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
    } catch (error) {
      if (token !== requestTokenRef.current) {
        return;
      }

      if (error instanceof ApiError && error.status === 401) {
        router.replace('/auth/login?next=/watchlist');
        return;
      }

      setError('Could not load more saved series. Please try again.');
    } finally {
      loadingMoreRef.current = false;

      if (token === requestTokenRef.current) {
        setLoadingMore(false);
      }
    }
  }, [loading, page, router, series.length, totalPages, user]);

  useEffect(() => {
    const sentinel = sentinelRef.current;

    if (
      !sentinel ||
      loading ||
      loadingMore ||
      series.length === 0 ||
      page >= totalPages
    ) {
      return;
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
      observer.disconnect();
    };
  }, [loading, loadingMore, loadMore, page, series.length, totalPages]);

  async function handleRemove(tmdbId: number) {
    setRemovingId(tmdbId);
    setError(null);

    try {
      await removeFromWatchlist(tmdbId);
      const nextTotal = Math.max(0, total - 1);

      setSeries((current) => current.filter((item) => item.tmdbId !== tmdbId));
      setTotal(nextTotal);
      setTotalPages(Math.ceil(nextTotal / PAGE_LIMIT));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/auth/login?next=/watchlist');
        return;
      }

      setError('Could not remove that series. Please try again.');
    } finally {
      setRemovingId(null);
    }
  }

  if (authLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center px-6">
        <p className="text-zinc-400">Checking login…</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center px-6">
        <p className="text-zinc-400">
          Redirecting to login to see your watchlist…
        </p>
      </main>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-800">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <Link href="/" className="text-lg font-bold tracking-tight">
            Finished Series
          </Link>
          <nav className="flex items-center gap-3 text-sm">
            <Link
              href="/"
              className="text-zinc-400 transition hover:text-zinc-200"
            >
              Home
            </Link>
            <Link
              href="/profile"
              className="text-zinc-400 transition hover:text-zinc-200"
            >
              Profile
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8">
        <section className="mb-8">
          <p className="mb-2 text-sm font-medium tracking-wide text-emerald-400">
            Your watchlist
          </p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Saved for later
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            {total.toLocaleString()} series saved.
          </p>
        </section>

        {error ? (
          <p
            className="mb-4 rounded-xl border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-300"
            role="alert"
          >
            {error}
          </p>
        ) : null}

        {loading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 10 }, (_, index) => (
              <div
                key={index}
                className="aspect-[2/3] animate-pulse rounded-xl border border-zinc-800 bg-zinc-900"
              />
            ))}
          </div>
        ) : series.length > 0 ? (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {series.map((item) => (
                <WatchlistCard
                  key={item.tmdbId}
                  series={item}
                  removing={removingId === item.tmdbId}
                  onRemove={handleRemove}
                />
              ))}
            </div>

            <div ref={sentinelRef} aria-hidden="true" className="h-1" />

            {loadingMore ? (
              <p className="mt-6 text-center text-sm text-zinc-400">
                Loading more saved series…
              </p>
            ) : null}

            {!loadingMore && page >= totalPages && totalPages > 0 ? (
              <p className="mt-6 text-center text-sm text-zinc-500">
                You have reached the end.
              </p>
            ) : null}
          </>
        ) : (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 px-6 py-12 text-center">
            <h2 className="text-lg font-semibold">Your watchlist is empty.</h2>
            <p className="mt-2 text-sm text-zinc-400">
              Browse finished series and save something to watch later.
            </p>
            <Link
              href="/"
              className="mt-4 inline-block rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500"
            >
              Browse series
            </Link>
          </div>
        )}
      </main>

      <TmdbAttribution />
    </div>
  );
}
