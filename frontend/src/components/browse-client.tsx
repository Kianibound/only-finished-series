'use client';

import Link from 'next/link';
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
import { useOptimisticSearchParams } from '@/lib/use-optimistic-search-params';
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

interface EffectiveFilters {
  genre: string;
  network: string;
  type: string;
  year: string;
  minRating: string;
  sort: string;
}

/**
 * The API query is built from exactly the values the filter controls
 * display, plus the category's hidden identity params (region /
 * vote bounds, spelled out in the category description). The old
 * code merged category defaults UNDER the controls: e.g. Anime
 * showed "All genres" while the API filtered genre=anime, Top Rated
 * showed "Most popular" while the API sorted by rating, and picking
 * the displayed default could never clear the hidden one.
 */
function buildParams(
  category: BrowseCategory,
  filters: EffectiveFilters,
): SeriesListParams {
  return {
    region: category.params.region,
    minVotes: category.params.minVotes,
    maxVotes: category.params.maxVotes,
    genre: filters.genre || undefined,
    network: filters.network || undefined,
    type: filters.type || undefined,
    year: filters.year ? Number(filters.year) : undefined,
    minRating: filters.minRating ? Number(filters.minRating) : undefined,
    sort: filters.sort || undefined,
  };
}

export function BrowseClient() {
  // Optimistic params (see useOptimisticSearchParams): picks display
  // and fetch immediately, consecutive changes never read stale URL
  // state, and Back/refresh restore exactly what the URL says.
  const { params: searchParams, updateParams } = useOptimisticSearchParams();
  const hasCategory = searchParams.has('category');
  const categoryKey = searchParams.get('category') ?? 'popular';
  const category = getBrowseCategory(categoryKey);

  // Effective filter values = what the controls display = what the
  // API receives. A missing param falls back to the category default
  // (Anime -> genre anime, Top Rated -> sort rating, Rating 8+ ->
  // minRating 8, Best Miniseries -> type MINISERIES); an explicitly
  // empty param (genre=) means the user cleared it and overrides the
  // category default. Sort is always explicit for the same reason:
  // "Most popular" on a rating-sorted category writes sort=popular
  // instead of deleting the param back into the category default.
  function effectiveValue(
    key: string,
    categoryDefault: string | number | undefined,
  ): string {
    const raw = searchParams.get(key);

    if (raw !== null) {
      return raw;
    }

    return categoryDefault === undefined ? '' : String(categoryDefault);
  }

  const genreFilter = effectiveValue('genre', category.params.genre);
  const networkFilter = effectiveValue('network', category.params.network);
  const typeFilter = effectiveValue('type', category.params.type);
  const yearFilter = effectiveValue('year', category.params.year);
  const minRatingFilter = effectiveValue(
    'minRating',
    category.params.minRating,
  );
  const sortFilter = effectiveValue('sort', category.params.sort ?? 'popular');
  const filters: EffectiveFilters = {
    genre: genreFilter,
    network: networkFilter,
    type: typeFilter,
    year: yearFilter,
    minRating: minRatingFilter,
    sort: sortFilter,
  };
  const threshold = category.ratingChips?.includes(Number(minRatingFilter))
    ? Number(minRatingFilter)
    : null;
  const title = !hasCategory
    ? 'Browse series'
    : category.ratingChips
      ? minRatingFilter
        ? `Rating ${minRatingFilter}+`
        : 'Highest Rated'
      : category.title;
  const description = hasCategory
    ? category.description
    : 'Finished series matching your filters — every show here has ended.';
  const filterKey = buildListFilterKey({
    category: categoryKey,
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

      try {
        const result = await fetchSeries({
          ...buildParams(category, filters),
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
    // filters/category are derived from the params in filterKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);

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

      try {
        const result = await fetchSeries({
          ...buildParams(category, filters),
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
    // filters/category are derived from the params in filterKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error, loading, page, series.length, totalPages, filterKey]);

  // After the restored items render, jump back to the saved row before paint.
  useLayoutEffect(() => {
    if (scrollTargetRef.current !== null && !loading && series.length > 0) {
      const savedY = scrollTargetRef.current;
      scrollTargetRef.current = null;
      scrollToSavedY(savedY);
    }
  }, [loading, series]);

  function selectThreshold(value: number) {
    updateParams({ minRating: String(value) });
  }

  function resetFilters() {
    clearListSnapshot(BROWSE_LIST_KEY);
    // Back to the category defaults, which the controls then display
    // truthfully (on the no-category results page that is simply
    // "Most popular" with every other filter cleared).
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
          <MutedText className="mt-3">{description}</MutedText>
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
            sort={sortFilter}
            genres={genres}
            onGenreChange={(value) => updateParams({ genre: value })}
            onNetworkChange={(value) => updateParams({ network: value })}
            onTypeChange={(value) => updateParams({ type: value })}
            onYearChange={(value) => updateParams({ year: value })}
            onMinRatingChange={(value) => updateParams({ minRating: value })}
            onSortChange={(value) => updateParams({ sort: value })}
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
