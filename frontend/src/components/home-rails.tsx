'use client';

import { useEffect, useState } from 'react';
import { Rail } from '@/components/rail';
import { BROWSE_CATEGORIES } from '@/lib/home-categories';
import { fetchSeries, type SeriesSummary } from '@/lib/series-api';
import { Skeleton } from '@/components/ui';

const RAIL_LIMIT = 12;
const RAILS_CACHE_TTL_MS = 5 * 60 * 1000;

// Module-level cache: survives home <-> More navigation, so a round trip
// does not refetch all 11 rails (and trip the backend rate limiter).
let railsCache: { rails: RailData[]; fetchedAt: number } | null = null;

interface RailData {
  key: string;
  title: string;
  moreHref: string;
  series: SeriesSummary[];
}

// Returns the cached rails when the cache exists and is still fresh.
function getCachedRails(): RailData[] | null {
  if (
    railsCache !== null &&
    Date.now() - railsCache.fetchedAt < RAILS_CACHE_TTL_MS
  ) {
    return railsCache.rails;
  }

  return null;
}

interface HomeRailsProps {
  /**
   * Shifts the plain/wash alternation by one when a section above the rails
   * is hidden (e.g. the watch-goal widget for guests), keeping the
   * one-by-one sequence strict.
   */
  toneOffset?: number;
}

export function HomeRails({ toneOffset = 0 }: HomeRailsProps) {
  const [rails, setRails] = useState<RailData[]>(() => getCachedRails() ?? []);
  const [loading, setLoading] = useState(() => getCachedRails() === null);

  useEffect(() => {
    let cancelled = false;

    // A fresh cache means no fetch: the state is already initialized from it.
    if (getCachedRails() !== null) {
      return;
    }

    const categories = BROWSE_CATEGORIES.filter(
      (category) => category.showOnHome,
    );

    async function loadRails() {
      try {
        const results = await Promise.all(
          categories.map(async (category) => {
            const result = await fetchSeries({
              // Rail-only params when set (Recently Ended > 7);
              // the More page always uses category.params in full.
              ...(category.homeParams ?? category.params),
              page: 1,
              limit: RAIL_LIMIT,
            });

            return {
              key: category.key,
              title: category.title,
              moreHref: `/browse?category=${category.key}`,
              series: result.items,
            };
          }),
        );

        if (!cancelled) {
          const visible = results.filter((rail) => rail.series.length >= 5);
          railsCache = { rails: visible, fetchedAt: Date.now() };
          setRails(visible);
        }
      } catch {
        if (!cancelled) {
          setRails([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadRails();

    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="mt-10 space-y-10">
        {Array.from({ length: 5 }, (_, rowIndex) => (
          <div key={rowIndex}>
            <Skeleton className="h-7 w-40 rounded bg-zinc-800" />
            <div className="mt-4 flex gap-4 overflow-hidden">
              {Array.from({ length: 6 }, (_, cardIndex) => (
                <Skeleton
                  key={cardIndex}
                  className="aspect-[2/3] w-[172px] flex-none rounded-[18px] border border-zinc-800 bg-zinc-900 sm:w-[216px]"
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div>
      {rails.map((rail, railIndex) => (
        <Rail
          key={rail.key}
          title={rail.title}
          moreHref={rail.moreHref}
          series={rail.series}
          tone={(railIndex + toneOffset) % 2 === 0 ? 'plain' : 'wash'}
          eagerFirst={railIndex === 0 ? 6 : 0}
        />
      ))}
    </div>
  );
}
