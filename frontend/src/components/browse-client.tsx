'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { BackToHome } from '@/components/back-to-home';
import { Filters } from '@/components/filters';
import { SeriesLinkCard } from '@/components/series-link-card';
import { SiteHeader } from '@/components/site-header';
import { TmdbAttribution } from '@/components/tmdb-attribution';
import { getBrowseCategory, type BrowseCategory } from '@/lib/home-categories';
import {
  fetchGenres,
  fetchSeries,
  type Genre,
  type SeriesListParams,
  type SeriesSummary,
} from '@/lib/series-api';
import {
  BROWSE_LIST_KEY,
  buildListFilterKey,
  clearListSnapshot,
  loadListSnapshot,
  saveListSnapshot,
  scrollToSavedY,
} from '@/lib/list-restore';
import {
  Button,
  Card,
  MutedText,
  SectionTitle,
  Skeleton,
  buttonClasses,
} from '@/components/ui';

const PAGE_LIMIT = 20;

interface FilterOverrides {
  genre?: string;
  network?: string;
  type?: string;
  year?: string;
  minRating?: string;
  sort?: string;
}

function textParam(value: string | null): string {
  return value ?? '';
}

function categoryParams(
  category: BrowseCategory,
  threshold: number,
): SeriesListParams {
  return category.ratingChips
    ? { ...category.params, minRating: threshold }
    : category.params;
}

function buildParams(
  category: BrowseCategory,
  threshold: number,
  overrides: FilterOverrides,
): SeriesListParams {
  const base = categoryParams(category, threshold);

  return {
    ...base,
    genre: overrides.genre || base.genre,
    network: overrides.network || base.network,
    type: overrides.type || base.type,
    year: overrides.year ? Number(overrides.year) : base.year,
    minRating: overrides.minRating
      ? Number(overrides.minRating)
      : base.minRating,
    sort: overrides.sort || base.sort,
  };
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

  const genreFilter = textParam(searchParams.get('genre'));
  const networkFilter = textParam(searchParams.get('network'));
  const typeFilter = textParam(searchParams.get('type'));
  const yearFilter = textParam(searchParams.get('year'));
  const minRatingFilter = textParam(searchParams.get('minRating'));
  const sortFilter = textParam(searchParams.get('sort'));
  const filterKey = buildListFilterKey({
    category: categoryKey,
    threshold,
    genre: genreFilter || undefined,
    network: networkFilter || undefined,
    type: typeFilter || undefined,
    year: yearFilter || undefined,
    minRating: minRatingFilter || undefined,
    sort: sortFilter || undefined,
  });

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const requestTokenRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const scrollTargetRef = useRef<number | null>(null);
  const prevLoadingMoreRef = useRef(false);
  const latestRef = useRef({
    series: [] as SeriesSummary[],
    page: 1,
    total: 0,
    totalPages: 0,
    loading: true,
    loadingMore: false,
    error: null as string | null,
    filterKey: '',
  });

  const [genres, setGenres] = useState<Genre[]>([]);
  const [series, setSeries] = useState<SeriesSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mirror the latest list state for the scroll listener (registered once).
  useEffect(() => {
    latestRef.current = {
      series,
      page,
      total,
      totalPages,
      loading,
      loadingMore,
      error,
      filterKey,
    };
  });

  const saveCurrent = useCallback(() => {
    const latest = latestRef.current;

    // Only save a settled list — never overwrite a good snapshot with a
    // loading or error state.
    if (
      latest.loading ||
      latest.loadingMore ||
      latest.error !== null ||
      latest.series.length === 0
    ) {
      return;
    }

    saveListSnapshot(BROWSE_LIST_KEY, {
      items: latest.series,
      page: latest.page,
      total: latest.total,
      totalPages: latest.totalPages,
      scrollY: window.scrollY,
      savedAt: Date.now(),
      filterKey: latest.filterKey,
    });
  }, []);

  // Save the position while scrolling (debounced) and once more when leaving
  // the page, so a click on a card right after scrolling still restores.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    function onScroll() {
      if (timer !== null) {
        clearTimeout(timer);
      }

      timer = setTimeout(() => {
        timer = null;
        saveCurrent();
      }, 200);
    }

    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScroll);

      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }

      saveCurrent();
    };
  }, [saveCurrent]);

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
    const token = requestTokenRef.current + 1;
    requestTokenRef.current = token;

    async function loadInitialPage() {
      // A snapshot from this same category + filters restores the list as-is
      // (no fetch) — the user comes back to the row they left.
      const snapshot = loadListSnapshot(BROWSE_LIST_KEY);

      if (snapshot !== null && snapshot.filterKey === filterKey) {
        loadingMoreRef.current = false;
        setSeries(snapshot.items);
        setTotal(snapshot.total);
        setPage(snapshot.page);
        setTotalPages(snapshot.totalPages);
        setError(null);
        setLoadingMore(false);
        setLoading(false);
        scrollTargetRef.current = snapshot.scrollY;
        return;
      }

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
          ...buildParams(activeCategory, activeThreshold, {
            genre: genreFilter,
            network: networkFilter,
            type: typeFilter,
            year: yearFilter,
            minRating: minRatingFilter,
            sort: sortFilter,
          }),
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
  }, [
    categoryKey,
    requestedThreshold,
    genreFilter,
    networkFilter,
    typeFilter,
    yearFilter,
    minRatingFilter,
    sortFilter,
    filterKey,
  ]);

  // A page just finished loading — save the grown list.
  useEffect(() => {
    if (
      prevLoadingMoreRef.current &&
      !loadingMore &&
      !loading &&
      error === null &&
      series.length > 0
    ) {
      saveCurrent();
    }

    prevLoadingMoreRef.current = loadingMore;
  }, [loadingMore, loading, error, series.length, saveCurrent]);

  useEffect(() => {
    const sentinel = sentinelRef.current;

    if (
      !sentinel ||
      loading ||
      loadingMoreRef.current ||
      error !== null ||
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
          ...buildParams(activeCategory, activeThreshold, {
            genre: genreFilter,
            network: networkFilter,
            type: typeFilter,
            year: yearFilter,
            minRating: minRatingFilter,
            sort: sortFilter,
          }),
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
    error,
    loading,
    page,
    requestedThreshold,
    series.length,
    totalPages,
    genreFilter,
    networkFilter,
    typeFilter,
    yearFilter,
    minRatingFilter,
    sortFilter,
  ]);

  // After the restored items render, jump back to the saved row before paint.
  useLayoutEffect(() => {
    if (scrollTargetRef.current !== null && !loading && series.length > 0) {
      const savedY = scrollTargetRef.current;
      scrollTargetRef.current = null;
      scrollToSavedY(savedY);
    }
  }, [loading, series]);

  function updateParams(updates: Record<string, string | undefined>) {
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
    router.replace(query ? `/browse?${query}` : '/browse', { scroll: false });
  }

  function selectThreshold(value: number) {
    updateParams({ minRating: String(value) });
  }

  function resetFilters() {
    clearListSnapshot(BROWSE_LIST_KEY);
    updateParams({
      genre: undefined,
      network: undefined,
      type: undefined,
      year: undefined,
      minRating: undefined,
      sort: undefined,
    });
  }

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <main className="mx-auto max-w-7xl px-4 py-8">
        <BackToHome variant="inline" label="Back to home" />

        <section className="mt-6 max-w-3xl">
          <p className="mb-2 text-sm font-medium tracking-wide text-emerald-400">
            Browse
          </p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {title}
          </h1>
          <MutedText className="mt-3">{category.description}</MutedText>
        </section>

        {category.ratingChips ? (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <MutedText as="span">Minimum rating:</MutedText>
            {category.ratingChips.map((value) => (
              <Button
                variant={value === threshold ? 'primary' : 'ghost'}
                size="sm"
                hoverTone="emerald"
                key={value}
                type="button"
                onClick={() => selectThreshold(value)}
                aria-pressed={value === threshold}
              >
                {value}+
              </Button>
            ))}
          </div>
        ) : null}

        <div className="mt-5">
          <Filters
            genre={genreFilter}
            network={networkFilter}
            type={typeFilter}
            year={yearFilter}
            minRating={minRatingFilter}
            sort={sortFilter || 'popular'}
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
            onReset={resetFilters}
          />
        </div>

        <div
          id="browse-results"
          className="mt-6 flex items-center justify-between gap-3"
        >
          <MutedText>
            {loading ? 'Loading series…' : `${total.toLocaleString()} series`}
          </MutedText>
        </div>

        {error ? (
          <Card
            tone="danger"
            padding="none"
            className="mt-4 px-4 py-3 text-sm text-red-300"
            role="alert"
          >
            <p>{error}</p>
            <Button
              variant="primary"
              size="sm"
              type="button"
              onClick={() => setError(null)}
              className="mt-2"
            >
              Try again
            </Button>
          </Card>
        ) : null}

        {loading ? (
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 10 }, (_, index) => (
              <Skeleton
                key={index}
                className="aspect-[2/3] rounded-xl border border-zinc-800 bg-zinc-900"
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
              <MutedText className="mt-6 text-center">
                Loading more series…
              </MutedText>
            ) : null}

            {!loadingMore && page >= totalPages && totalPages > 0 ? (
              <p className="mt-6 text-center text-sm text-zinc-400">
                You have reached the end.
              </p>
            ) : null}
          </>
        ) : !error ? (
          <div className="mt-10 rounded-2xl border border-zinc-800 bg-zinc-900/40 px-6 py-12 text-center">
            <SectionTitle>No series found</SectionTitle>
            <MutedText className="mt-2">
              There are no series matching these filters.
            </MutedText>
            <Link
              href="/"
              className={`${buttonClasses('primary', 'md')} mt-4 inline-block`}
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
