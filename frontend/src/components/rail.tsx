'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef } from 'react';
import type { MouseEvent } from 'react';
import { SectionToneWrap, type SectionTone } from '@/components/section-wash';
import { SeriesLinkCard } from '@/components/series-link-card';
import { seriesArtworkPreloadProps } from '@/lib/images';
import {
  navigateWithTransition,
  transitionOrigin,
} from '@/lib/page-transition';
import type { SeriesSummary } from '@/lib/series-api';

interface RailProps {
  title: string;
  moreHref?: string;
  series: SeriesSummary[];
  /** Alternating section treatment; defaults to plain outside the home page. */
  tone?: SectionTone;
  /** Wider cards (detail Similar: four across + a peek of the fifth). */
  wide?: boolean;
  /** First N cards load posters eagerly (first rail on home). */
  eagerFirst?: number;
}

export function Rail({
  title,
  moreHref,
  series,
  tone = 'plain',
  wide = false,
  eagerFirst = 0,
}: RailProps) {
  const router = useRouter();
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

  function handleMoreClick(event: MouseEvent<HTMLAnchorElement>) {
    if (
      !moreHref ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    event.preventDefault();
    const backdrop =
      series.find((item) => item.backdropPath !== null)?.backdropPath ?? null;
    navigateWithTransition(
      {
        href: moreHref,
        title,
        backdropPath: backdrop,
        ...transitionOrigin(event),
      },
      () => router.push(moreHref),
    );
  }

  const washBackdrop =
    series.find((item) => item.backdropPath !== null)?.backdropPath ?? null;

  return (
    <SectionToneWrap tone={tone} backdropPath={washBackdrop} className="mt-6">
      <section
        aria-label={title}
        className="[content-visibility:auto] [contain-intrinsic-size:auto_430px]"
      >
        <div className="relative z-[1] flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
            {title}
          </h2>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => scroll(-1)}
              aria-label={`Scroll ${title} left`}
              className="group hidden h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] leading-none text-zinc-300 transition duration-200 ease-out hover:-translate-y-px hover:border-emerald-400/70 hover:bg-emerald-400/10 hover:text-white active:translate-y-0 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 md:inline-flex"
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="h-5 w-5 -translate-x-px transition-transform duration-200 ease-out group-hover:-translate-x-[3px]"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m14.5 5.5-6.5 6.5 6.5 6.5" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => scroll(1)}
              aria-label={`Scroll ${title} right`}
              className="group hidden h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] leading-none text-zinc-300 transition duration-200 ease-out hover:-translate-y-px hover:border-emerald-400/70 hover:bg-emerald-400/10 hover:text-white active:translate-y-0 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 md:inline-flex"
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="h-5 w-5 translate-x-px transition-transform duration-200 ease-out group-hover:translate-x-[3px]"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />
              </svg>
            </button>
            {moreHref ? (
              <Link
                href={moreHref}
                onClick={handleMoreClick}
                {...seriesArtworkPreloadProps({ backdropPath: washBackdrop })}
                aria-label={`More ${title}`}
                className="inline-flex min-h-11 items-center justify-center rounded-full px-3.5 py-2 text-sm font-bold leading-none border border-emerald-300/35 text-emerald-300 transition-[border-color,color,background-color] duration-200 ease-out hover:border-[#eafff2] hover:bg-emerald-300/[0.07] hover:text-[#eafff2] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                More
              </Link>
            ) : null}
          </div>
        </div>

        <div
          ref={scrollerRef}
          className="relative mt-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-0.5 pb-3.5 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {series.map((item, itemIndex) => (
            <SeriesLinkCard
              key={item.tmdbId}
              series={item}
              eager={itemIndex < eagerFirst}
              className={
                wide
                  ? 'w-[min(72vw,262px)] flex-none snap-start'
                  : 'w-[172px] flex-none snap-start sm:w-[216px]'
              }
            />
          ))}
        </div>
      </section>
    </SectionToneWrap>
  );
}
