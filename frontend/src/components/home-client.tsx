'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackToTop } from '@/components/back-to-top';
import { Filters } from '@/components/filters';
import { HomeRails } from '@/components/home-rails';
import { PosterCard } from '@/components/poster-card';
import { RandomSeriesButton } from '@/components/random-series-button';
import { TmdbAttribution } from '@/components/tmdb-attribution';
import {
  fetchGenres,
  fetchNetworks,
  fetchSeries,
  type Genre,
  type Network,
  type SeriesSummary,
} from '@/lib/series-api';

const PAGE_LIMIT = 20;

function numberParam(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }

  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : undefined;
}

function textParam(value: string | null): string {
  return value ?? '';
}

export function HomeClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQ = textParam(searchParams.get('q'));
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const requestTokenRef = useRef(0);
  const loadingMoreRef = useRef(false);

  const [genres, setGenres] = useState<Genre[]>([]);
  const [networks, setNetworks] = useState<Network[]>([]);
  const [series, setSeries] = useState<SeriesSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    Promise.all([fetchGenres(), fetchNetworks()])
      .then(([genreList, networkList]) => {
        if (!cancelled) {
          setGenres(genreList);
          setNetworks(networkList);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGenres([]);
          setNetworks([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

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

      try {
        const result = await fetchSeries({
          q: searchParams.get('q') ?? undefined,
          genre: searchParams.get('genre') ?? undefined,
          network: searchParams.get('network') ?? undefined,
          type: searchParams.get('type') ?? undefined,
          year: numberParam(searchParams.get('year')),
          minRating: numberParam(searchParams.get('minRating')),
          sort: searchParams.get('sort') ?? undefined,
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
          setError('Could not load series. Please try again.');
        }
      } finally {
        if (token === requestTokenRef.current) {
          setLoading(false);
        }
      }
    }

    void loadInitialPage();
  }, [searchParams]);

  const loadMore = useCallback(async () => {
    if (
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
      const result = await fetchSeries({
        q: searchParams.get('q') ?? undefined,
        genre: searchParams.get('genre') ?? undefined,
        network: searchParams.get('network') ?? undefined,
        type: searchParams.get('type') ?? undefined,
        year: numberParam(searchParams.get('year')),
        minRating: numberParam(searchParams.get('minRating')),
        sort: searchParams.get('sort') ?? undefined,
        page: page + 1,
        limit: PAGE_LIMIT,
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
    } catch {
      if (token === requestTokenRef.current) {
        setError('Could not load more series. Please try again.');
      }
    } finally {
      loadingMoreRef.current = false;

      if (token === requestTokenRef.current) {
        setLoadingMore(false);
      }
    }
  }, [loading, page, searchParams, series.length, totalPages]);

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

  const updateParams = useCallback(
    (updates: Record<string, string | undefined>) => {
      const params = new URLSearchParams(searchParams.toString());

      for (const [key, value] of Object.entries(updates)) {
        if (value === undefined || value === '') {
          params.delete(key);
        } else {
          params.set(key, value);
        }
      }

      params.delete('page');

      const query = params.toString();
      router.replace(query ? `/?${query}` : '/', { scroll: false });
    },
    [router, searchParams],
  );

  function handleSearch(value: string) {
    updateParams({ q: value.trim() || undefined });
  }

  function handleReset() {
    router.replace('/', { scroll: false });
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
              href="/auth/login"
              className="rounded-lg bg-emerald-600 px-3 py-2 font-medium text-white transition hover:bg-emerald-500"
            >
              Log in
            </Link>
            <Link
              href="/auth/register"
              className="rounded-lg border border-zinc-700 px-3 py-2 text-zinc-200 transition hover:border-emerald-500"
            >
              Register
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
        <section className="mb-8 max-w-3xl">
          <p className="mb-2 text-sm font-medium tracking-wide text-emerald-400">
            Finished Series
          </p>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            Only finished series
          </h1>
          <p className="mt-3 text-base text-zinc-400 sm:text-lg">
            Every show here has ended. No waiting for a next season, no
            cancelled-on-a-cliffhanger surprises.
          </p>
          <div className="mt-5">
            <RandomSeriesButton
              genre={searchParams.get('genre') ?? undefined}
              type={searchParams.get('type') ?? undefined}
              minRating={searchParams.get('minRating') ?? undefined}
            />
          </div>
        </section>

        <HomeRails />

        <div className="mt-12">
          <Filters
            key={urlQ}
            defaultQ={urlQ}
            genre={textParam(searchParams.get('genre'))}
            network={textParam(searchParams.get('network'))}
            type={textParam(searchParams.get('type'))}
            year={textParam(searchParams.get('year'))}
            minRating={textParam(searchParams.get('minRating'))}
            sort={textParam(searchParams.get('sort')) || 'popular'}
            genres={genres}
            networks={networks}
            onSearch={handleSearch}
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
            onReset={handleReset}
          />
        </div>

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
                <PosterCard key={item.tmdbId} series={item} />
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
              Nothing matches these filters. Try a different title, genre, or
              network.
            </p>
            <button
              type="button"
              onClick={handleReset}
              className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500"
            >
              Clear filters
            </button>
          </div>
        ) : null}
      </main>

      <div className="pb-24 sm:pb-0">
        <TmdbAttribution />
      </div>

      <BackToTop />
    </div>
  );
}
