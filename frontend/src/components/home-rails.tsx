'use client';

import { useEffect, useState } from 'react';
import { Rail } from '@/components/rail';
import { BROWSE_CATEGORIES } from '@/lib/home-categories';
import { fetchSeries, type SeriesSummary } from '@/lib/series-api';
import { Skeleton } from '@/components/ui';

const RAIL_LIMIT = 12;

interface RailData {
  key: string;
  title: string;
  moreHref: string;
  series: SeriesSummary[];
}

export function HomeRails() {
  const [rails, setRails] = useState<RailData[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const categories = BROWSE_CATEGORIES.filter(
      (category) => category.showOnHome,
    );

    async function loadRails() {
      try {
        const results = await Promise.all(
          categories.map(async (category) => {
            const result = await fetchSeries({
              ...category.params,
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
          setRails(results.filter((rail) => rail.series.length >= 5));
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
                  className="aspect-[2/3] w-36 flex-none rounded-xl border border-zinc-800 bg-zinc-900 sm:w-44"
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
      {rails.map((rail) => (
        <Rail
          key={rail.key}
          title={rail.title}
          moreHref={rail.moreHref}
          series={rail.series}
        />
      ))}
    </div>
  );
}
