'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackToTop } from '@/components/back-to-top';
import { Filters } from '@/components/filters';
import { Hero } from '@/components/hero';
import { HomeRails } from '@/components/home-rails';
import { SearchBox } from '@/components/search-box';
import { SeriesLinkCard } from '@/components/series-link-card';
import { SiteHeader } from '@/components/site-header';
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
  const [searchState, setSearchState] = useState<{
    query: string;
    items: SeriesSummary[];
    total: number;
    error: string | null;
  } | null>(null);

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
    const query = urlQ.trim();

    if (!query) {
      return;
    }

    let cancelled = false;

    fetchSeries({ q: query, limit: 50, page: 1 })
      .then((result) => {
        if (!cancelled) {
          setSearchState({
            query,
            items: result.items,
            total: result.total,
            error: null,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSearchState({
            query,
            items: [],
            total: 0,
            error: 'Could not load search results. Please try again.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [urlQ]);

  const searchLoading = Boolean(urlQ) && searchState?.query !== urlQ.trim();
  const searchResults =
    searchState?.query === urlQ.trim() ? searchState.items : [];
  const searchTotal =
    searchState?.query === urlQ.trim() ? searchState.total : 0;
  const searchError =
    searchState?.query === urlQ.trim() ? searchState.error : null;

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

  function handleFind() {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('q');
    params.delete('page');
    const query = params.toString();

    router.push(query ? `/browse?${query}` : '/browse');
  }

  return (
    <div className="min-h-screen">
      <SiteHeader searchQuery={urlQ} />

      <Hero
        genre={searchParams.get('genre') ?? undefined}
        type={searchParams.get('type') ?? undefined}
        minRating={searchParams.get('minRating') ?? undefined}
      />

      <main className="mx-auto max-w-7xl px-4 py-8">
        <div className="mb-6 max-w-2xl">
          <SearchBox key={urlQ} initialQuery={urlQ} onSearch={handleSearch} />
        </div>

        <div className="mb-8">
          <Filters
            genre={textParam(searchParams.get('genre'))}
            network={textParam(searchParams.get('network'))}
            type={textParam(searchParams.get('type'))}
            year={textParam(searchParams.get('year'))}
            minRating={textParam(searchParams.get('minRating'))}
            sort={textParam(searchParams.get('sort')) || 'popular'}
            genres={genres}
            networks={networks}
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
            onFind={handleFind}
          />
        </div>

        {urlQ ? (
          <section className="mb-8" aria-labelledby="search-results-heading">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2
                id="search-results-heading"
                className="text-xl font-bold tracking-tight sm:text-2xl"
              >
                Search results
              </h2>
              <button
                type="button"
                onClick={() => handleSearch('')}
                className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 transition hover:border-emerald-500 hover:text-white"
              >
                Clear search
              </button>
            </div>

            <p className="mt-1 text-sm text-zinc-400">
              {searchLoading
                ? `Searching for “${urlQ}”…`
                : `${searchTotal.toLocaleString()} ${
                    searchTotal === 1 ? 'match' : 'matches'
                  } for “${urlQ}”`}
            </p>

            {searchError ? (
              <p
                className="mt-4 rounded-xl border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-300"
                role="alert"
              >
                {searchError}
              </p>
            ) : null}

            {!searchLoading && searchResults.length > 0 ? (
              <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {searchResults.map((item) => (
                  <SeriesLinkCard key={item.tmdbId} series={item} />
                ))}
              </div>
            ) : !searchLoading && !searchError ? (
              <p className="mt-4 text-sm text-zinc-400">
                No series match “{urlQ}”. Try a different title.
              </p>
            ) : null}
          </section>
        ) : null}

        <HomeRails />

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
