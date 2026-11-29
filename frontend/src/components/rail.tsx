'use client';

import Link from 'next/link';
import { useRef } from 'react';
import { SeriesLinkCard } from '@/components/series-link-card';
import type { SeriesSummary } from '@/lib/series-api';

interface RailProps {
  title: string;
  moreHref?: string;
  series: SeriesSummary[];
}

export function Rail({ title, moreHref, series }: RailProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  function scroll(direction: -1 | 1) {
    const scroller = scrollerRef.current;

    if (!scroller) {
      return;
    }

    scroller.scrollBy({
      left: direction * Math.max(240, scroller.clientWidth * 0.8),
      behavior: 'smooth',
    });
  }

  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
          {title}
        </h2>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => scroll(-1)}
            aria-label={`Scroll ${title} left`}
            className="hidden h-9 w-9 items-center justify-center rounded-full border border-zinc-700 text-zinc-300 transition hover:border-emerald-500 hover:text-white md:inline-flex"
          >
            ←
          </button>
          <button
            type="button"
            onClick={() => scroll(1)}
            aria-label={`Scroll ${title} right`}
            className="hidden h-9 w-9 items-center justify-center rounded-full border border-zinc-700 text-zinc-300 transition hover:border-emerald-500 hover:text-white md:inline-flex"
          >
            →
          </button>
          {moreHref ? (
            <Link
              href={moreHref}
              aria-label={`More ${title}`}
              className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 transition hover:border-emerald-500 hover:text-white"
            >
              More
            </Link>
          ) : null}
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="mt-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {series.map((item) => (
          <SeriesLinkCard
            key={item.tmdbId}
            series={item}
            className="w-36 flex-none snap-start sm:w-44"
          />
        ))}
      </div>
    </section>
  );
}
