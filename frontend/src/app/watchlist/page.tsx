'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BackToHome } from '@/components/back-to-home';
import { BackToTop } from '@/components/back-to-top';
import { TmdbAttribution } from '@/components/tmdb-attribution';
import { SiteHeader } from '@/components/site-header';
import { WatchlistCard } from '@/components/watchlist-card';
import { ApiError } from '@/lib/api-client';
import type { SeriesSummary } from '@/lib/series-api';
import { useCurrentUser } from '@/lib/use-current-user';
import { useWatchedState } from '@/lib/watched-state';
import { useWatchlistState } from '@/lib/watchlist-state';
import { useOptimisticSearchParams } from '@/lib/use-optimistic-search-params';
import {
  fetchWatchlist,
  removeFromWatchlist,
  type WatchlistSort,
} from '@/lib/watchlist-api';
import {
  Button,
  Card,
  MutedText,
  SectionTitle,
  Skeleton,
  buttonClasses,
} from '@/components/ui';

const PAGE_LIMIT = 20;

const SORT_OPTIONS: Array<{ value: WatchlistSort; label: string }> = [
  { value: 'rating', label: 'Highest rating' },
  { value: 'rating-asc', label: 'Lowest rating' },
  { value: 'recent', label: 'Recently added' },
];

function WatchlistContent() {
  const router = useRouter();
  const { user, loading: authLoading } = useCurrentUser();
  const { ids: watchedIds } = useWatchedState(user?.id ?? null);
  const { ids: watchlistIds } = useWatchlistState(user?.id ?? null);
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
  // Sort lives in the URL so Back/refresh keep it (optimistically,
  // see useOptimisticSearchParams).
  const { params, updateParams } = useOptimisticSearchParams();
  const sortParam = params.get('sort');
  const sort: WatchlistSort = SORT_OPTIONS.some(
    (option) => option.value === sortParam,
  )
    ? (sortParam as WatchlistSort)
    : 'recent';

  function setSort(value: WatchlistSort) {
    updateParams({ sort: value === 'recent' ? undefined : value });
  }
  const [removedIds, setRemovedIds] = useState<Set<number>>(
    () => new Set<number>(),
  );

  const watchedInWatchlist = useMemo(() => {
    let count = 0;

    for (const id of watchlistIds) {
      if (!removedIds.has(id) && watchedIds.has(id)) {
        count += 1;
      }
    }

    return count;
  }, [removedIds, watchedIds, watchlistIds]);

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
        const result = await fetchWatchlist({
          page: 1,
          limit: PAGE_LIMIT,
          sort,
        });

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
  }, [router, sort, user]);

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
      const result = await fetchWatchlist({
        page: page + 1,
        limit: PAGE_LIMIT,
        sort,
      });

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
  }, [loading, page, router, series.length, sort, totalPages, user]);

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
      setRemovedIds((current) => {
        const next = new Set(current);
        next.add(tmdbId);
        return next;
      });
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
      <SiteHeader />

      <main className="mx-auto max-w-7xl px-4 py-8">
        <BackToHome variant="inline" label="Back to home" />

        <section className="mb-8 mt-6">
          <p className="mb-2 text-sm font-medium tracking-wide text-emerald-400">
            Your watchlist
          </p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Saved for later
          </h1>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <MutedText>
                {total.toLocaleString()} series in your watchlist
              </MutedText>
              <p className="text-sm text-emerald-300/90">
                {watchedInWatchlist.toLocaleString()} of{' '}
                {total.toLocaleString()} watched
              </p>
            </div>
            <div
              className="flex flex-wrap items-center gap-2"
              role="group"
              aria-label="Sort watchlist"
            >
              {SORT_OPTIONS.map((option) => (
                <Button
                  variant={sort === option.value ? 'primary' : 'ghost'}
                  size="sm"
                  hoverTone="emerald"
                  key={option.value}
                  type="button"
                  onClick={() => setSort(option.value)}
                  aria-pressed={sort === option.value}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>
        </section>

        {error ? (
          <Card
            tone="danger"
            padding="none"
            className="mb-4 px-4 py-3 text-sm text-red-300"
            role="alert"
          >
            {error}
          </Card>
        ) : null}

        {loading ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {Array.from({ length: 10 }, (_, index) => (
              <Skeleton
                key={index}
                className="h-24 rounded-xl border border-zinc-800 bg-zinc-900 sm:h-auto sm:aspect-[2/3]"
              />
            ))}
          </div>
        ) : series.length > 0 ? (
          <>
            <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
              {series.map((item, index) => (
                <WatchlistCard
                  key={item.tmdbId}
                  series={item}
                  number={index + 1}
                  removing={removingId === item.tmdbId}
                  onRemove={handleRemove}
                />
              ))}
            </div>

            <div ref={sentinelRef} aria-hidden="true" className="h-1" />

            {loadingMore ? (
              <MutedText className="mt-6 text-center">
                Loading more saved series…
              </MutedText>
            ) : null}

            {!loadingMore && page >= totalPages && totalPages > 0 ? (
              <p className="mt-6 text-center text-sm text-zinc-400">
                You have reached the end.
              </p>
            ) : null}
          </>
        ) : (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 px-6 py-12 text-center">
            <SectionTitle>Your watchlist is empty.</SectionTitle>
            <MutedText className="mt-2">
              Browse finished series and save something to watch later.
            </MutedText>
            <Link
              href="/"
              className={`${buttonClasses('primary', 'md')} mt-4 inline-block`}
            >
              Browse series
            </Link>
          </div>
        )}
      </main>

      <TmdbAttribution />
      <BackToTop />
    </div>
  );
}

export default function WatchlistPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center px-6">
          <p className="text-zinc-400">Loading your watchlist…</p>
        </main>
      }
    >
      <WatchlistContent />
    </Suspense>
  );
}
