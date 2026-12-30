'use client';

import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { BackToTop } from '@/components/back-to-top';
import { Filters } from '@/components/filters';
import { Hero } from '@/components/hero';
import { HomeWatchGoalWidget } from '@/components/home-watch-goal-widget';
import { HomeRails } from '@/components/home-rails';
import { SectionToneWrap } from '@/components/section-wash';
import { SeriesLinkCard } from '@/components/series-link-card';
import { SiteHeader } from '@/components/site-header';
import { TimePlanner } from '@/components/time-planner';
import { TmdbAttribution } from '@/components/tmdb-attribution';
import {
  fetchGenres,
  fetchSeries,
  type Genre,
  type SeriesSummary,
} from '@/lib/series-api';
import { useOptimisticSearchParams } from '@/lib/use-optimistic-search-params';
import {
  buildListFilterKey,
  clearListSnapshot,
  HOME_LIST_KEY,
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
} from '@/components/ui';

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
  // Optimistic params: a filter pick shows and fetches immediately,
  // and "Find series" reads the latest intended filters even before
  // the URL replace commits (the old code read stale params there,
  // so results opened unfiltered).
  const {
    params: searchParams,
    updateParams,
    replaceParams,
    latestParams,
  } = useOptimisticSearchParams();
  const urlQ = textParam(searchParams.get('q'));
  const filterKey = buildListFilterKey({
    genre: searchParams.get('genre') ?? undefined,
    network: searchParams.get('network') ?? undefined,
    type: searchParams.get('type') ?? undefined,
    year: searchParams.get('year') ?? undefined,
    minRating: searchParams.get('minRating') ?? undefined,
    sort: searchParams.get('sort') ?? undefined,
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
  const [featured, setFeatured] = useState<SeriesSummary[]>([]);
  const [series, setSeries] = useState<SeriesSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Whether the watch-goal widget renders (logged in with a goal target).
  // Section tones flip from the filters down when it is hidden, so the
  // one-by-one wash/plain alternation stays strict for guests too.
  const [goalVisible, setGoalVisible] = useState(false);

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

    saveListSnapshot(HOME_LIST_KEY, {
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

  // Featured backdrops for the hero rotation and section washes. Failure
  // is silent: the hero falls back to the static collage.
  useEffect(() => {
    let cancelled = false;

    fetchSeries({ sort: 'rating', minVotes: 500, page: 1, limit: 12 })
      .then((result) => {
        if (!cancelled) {
          setFeatured(
            result.items
              .filter((item) => item.backdropPath !== null)
              .slice(0, 5),
          );
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    // Old links (and bookmarks) still point at /?q=… — send them to the
    // dedicated search page instead of showing results on the home page.
    const query = urlQ.trim();

    if (query) {
      const params = latestParams();
      params.set('q', query);
      params.delete('page');
      router.replace(`/search?${params.toString()}`);
    }
    // latestParams reads the optimistic query; urlQ changing is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlQ, router]);

  useEffect(() => {
    const token = requestTokenRef.current + 1;
    requestTokenRef.current = token;

    async function loadInitialPage() {
      // A snapshot from this same filtered list restores the list as-is
      // (no fetch) — the user comes back to the row they left.
      const snapshot = loadListSnapshot(HOME_LIST_KEY);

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
  }, [searchParams, filterKey]);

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
      loadingMore ||
      error !== null ||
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
  }, [error, loading, loadingMore, loadMore, page, series.length, totalPages]);

  // After the restored items render, jump back to the saved row before paint.
  useLayoutEffect(() => {
    if (scrollTargetRef.current !== null && !loading && series.length > 0) {
      const savedY = scrollTargetRef.current;
      scrollTargetRef.current = null;
      scrollToSavedY(savedY);
    }
  }, [loading, series]);

  function handleReset() {
    clearListSnapshot(HOME_LIST_KEY);
    replaceParams('');
  }

  function handleFind() {
    const params = latestParams();
    params.delete('q');
    params.delete('page');
    const query = params.toString();

    router.push(query ? `/browse?${query}` : '/browse');
  }

  function renderFilters(withFind: boolean) {
    return (
      <Filters
        genre={textParam(searchParams.get('genre'))}
        network={textParam(searchParams.get('network'))}
        type={textParam(searchParams.get('type'))}
        year={textParam(searchParams.get('year'))}
        minRating={textParam(searchParams.get('minRating'))}
        sort={textParam(searchParams.get('sort')) || 'popular'}
        genres={genres}
        onGenreChange={(value) => updateParams({ genre: value || undefined })}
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
        onFind={withFind ? handleFind : undefined}
      />
    );
  }

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <Hero
        featured={featured}
        genre={searchParams.get('genre') ?? undefined}
        type={searchParams.get('type') ?? undefined}
        minRating={searchParams.get('minRating') ?? undefined}
      />

      <main className="mx-auto max-w-7xl px-4 py-8">
        {/* Weekly puzzle intentionally not on home (profile + /puzzles keep
            it). Section tones below flip so wash/plain alternation stays
            strict with or without the watch-goal widget. */}
        <TimePlanner genres={genres} />

        <SectionToneWrap
          tone="wash"
          backdropPath={featured[0]?.backdropPath ?? null}
          className={goalVisible ? 'mt-6' : 'hidden'}
        >
          <HomeWatchGoalWidget onVisibilityChange={setGoalVisible} />
        </SectionToneWrap>

        <SectionToneWrap
          tone={goalVisible ? 'plain' : 'wash'}
          backdropPath={featured[1]?.backdropPath ?? null}
          className="mt-6"
        >
          {renderFilters(true)}
        </SectionToneWrap>

        <HomeRails toneOffset={goalVisible ? 1 : 0} />

        <SectionToneWrap
          tone={goalVisible ? 'plain' : 'wash'}
          backdropPath={featured[2]?.backdropPath ?? null}
          className="mt-6"
        >
          {renderFilters(false)}
        </SectionToneWrap>

        <SectionToneWrap
          tone={goalVisible ? 'wash' : 'plain'}
          backdropPath={featured[4]?.backdropPath ?? null}
          className="mt-6"
        >
          <div className="flex items-center justify-between gap-3">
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
                onClick={() => {
                  setError(null);
                  void loadMore();
                }}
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
                Nothing matches these filters. Try a different title, genre, or
                network.
              </MutedText>
              <Button
                variant="primary"
                size="md"
                type="button"
                onClick={handleReset}
                className="mt-4"
              >
                Clear filters
              </Button>
            </div>
          ) : null}
        </SectionToneWrap>
      </main>

      <div className="mx-auto max-w-7xl px-4 pb-24 sm:pb-8">
        <SectionToneWrap
          tone={goalVisible ? 'plain' : 'wash'}
          backdropPath={featured[3]?.backdropPath ?? null}
          className="mt-6"
        >
          <TmdbAttribution />
        </SectionToneWrap>
      </div>

      <BackToTop />
    </div>
  );
}
