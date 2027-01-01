'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/**
 * Exactly ONE footer per page — the complete footer (brand + tagline,
 * TMDB attribution, Suggest button) in one of two variants:
 *
 * - Infinite-scroll pages (home, browse, watchlist, profile): the
 *   complete footer is fixed to the viewport bottom, compact, so
 *   Suggest stays reachable while the list keeps growing. While
 *   content is still passing underneath it is frosted (translucent
 *   graphite + backdrop blur, cards visible behind it); once the
 *   page end is reached it turns fully opaque solid graphite.
 * - Every other page: the same complete footer sits static at the
 *   end of the page with generous padding. Nothing floats.
 *
 * The fixed variant renders an in-flow spacer of the same height
 * after the page content, so it never covers the end of the list;
 * the spacer doubles as the page-end sentinel. Its height is the
 * `--sticky-footer-h` token (globals.css, responsive). SiteFooter
 * also publishes `--footer-clearance` (bar height on sticky pages,
 * 0 elsewhere) so BackToTop / toasts sit above the bar only where
 * the bar exists.
 */
const STICKY_FOOTER_PATHS = new Set(['/', '/browse', '/watchlist', '/profile']);

function BrandMark({ small = false }: { small?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center bg-emerald-600 text-emerald-950 ${
        small
          ? 'h-6 w-6 rounded-md text-[10px]'
          : 'h-7 w-7 rounded-lg text-[11px]'
      }`}
    >
      ▶
    </span>
  );
}

function TmdbBadge() {
  return (
    <a
      href="https://www.themoviedb.org/"
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-2 text-zinc-400 transition hover:text-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
      aria-label="TMDB website"
    >
      <span className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-extrabold tracking-wide text-emerald-950">
        TMDB
      </span>
      <span>themoviedb.org</span>
    </a>
  );
}

function SuggestButton({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/suggest"
      className={`inline-flex h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-emerald-300/55 text-sm font-bold leading-none text-emerald-300 transition hover:border-emerald-200 hover:bg-emerald-300/[0.14] hover:text-emerald-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
        compact
          ? 'bg-emerald-300/[0.08] px-4 sm:px-6'
          : 'w-full px-6 hover:bg-emerald-300/[0.08] md:w-auto'
      }`}
    >
      Suggest a series to add
    </Link>
  );
}

function StaticFooter() {
  return (
    <footer className="mt-10 border-t border-white/[0.09] bg-white/[0.025]">
      {/* One vertical axis: every column stretches to the row height
          and centers its own block, with explicit line-heights, so
          brand / TMDB / button share the same center line instead of
          three blocks of different heights with uneven baselines. */}
      <div className="mx-auto grid max-w-7xl items-stretch gap-7 px-4 py-9 sm:px-8 md:grid-cols-[1.2fr_1.4fr_auto] md:gap-9">
        <div className="flex min-h-11 flex-col justify-center">
          <p className="flex items-center gap-2.5 text-lg font-extrabold leading-none tracking-tight text-zinc-100">
            <BrandMark />
            Finished Series
          </p>
          <p className="mt-2 max-w-xs text-sm leading-snug text-zinc-400">
            Only finished series — no waiting for a next season.
          </p>
        </div>

        <div className="flex min-h-11 flex-col justify-center text-[13px] leading-snug text-zinc-400">
          <p>
            This product uses the TMDB API but is not endorsed or certified by
            TMDB.
          </p>
          <div className="mt-2 leading-none">
            <TmdbBadge />
          </div>
        </div>

        <div className="flex min-h-11 items-center md:justify-end">
          <SuggestButton />
        </div>
      </div>
    </footer>
  );
}

function StickyFooter() {
  const spacerRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLElement>(null);
  const [atPageEnd, setAtPageEnd] = useState(false);

  useEffect(() => {
    const sentinel = spacerRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') {
      // No observer: solid is the safe resting state.
      setAtPageEnd(true);
      return;
    }

    // Bottom rootMargin shrinks the viewport by the bar's measured
    // height (token + safe-area inset), so "page end" means the
    // spacer is visible in the area above the bar, not merely hidden
    // underneath it. The observer only fires on crossings, so
    // infinite-scroll appends that push the spacer back down flip
    // the bar back to frosted with no scroll listener and no jank.
    const barHeight = barRef.current?.offsetHeight ?? 96;
    const observer = new IntersectionObserver(
      (entries) => {
        setAtPageEnd(entries.some((entry) => entry.isIntersecting));
      },
      { rootMargin: `0px 0px -${barHeight}px 0px`, threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      {/* In-flow spacer: reserves the bar's height after the content
          so the fixed footer never covers the end of the list. */}
      <div
        ref={spacerRef}
        aria-hidden="true"
        className="mt-10 h-[calc(var(--sticky-footer-h)+env(safe-area-inset-bottom))]"
      />
      <footer
        ref={barRef}
        className={`sticky-footer-bar fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] ${
          atPageEnd
            ? 'border-white/[0.09] bg-zinc-900'
            : // While scrolling: clearly transparent (30% graphite)
              // so the content passing behind stays visible and the
              // bar stops competing for focus; backdrop blur +
              // brighter text keep every word readable. Fully
              // opaque only at the page end (above).
              'border-white/10 bg-zinc-950/30 backdrop-blur-md backdrop-saturate-150'
        }`}
      >
        {/* One vertical axis: fixed bar height, every item centered
            on the same center line (items-center + content-center),
            explicit leading on every text line, logo and button
            self-centered — no uneven baselines between brand, TMDB
            sentence and Suggest. */}
        <div className="mx-auto grid h-[var(--sticky-footer-h)] max-w-7xl grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-3 gap-y-1.5 px-4 sm:px-8 lg:flex lg:gap-6">
          <p className="flex h-11 shrink-0 items-center gap-2.5 self-center">
            <BrandMark small />
            <span className="min-w-0">
              <span className="block text-sm font-extrabold leading-tight tracking-tight text-zinc-100">
                Finished Series
              </span>
              <span className="mt-0.5 hidden whitespace-nowrap text-xs leading-tight text-zinc-300 min-[420px]:block">
                Only finished series — no waiting for a next season.
              </span>
            </span>
          </p>

          <p className="order-3 col-span-2 flex min-h-8 items-center self-center text-[11px] leading-snug text-zinc-300 sm:text-xs lg:order-none lg:h-11 lg:min-w-0 lg:flex-1">
            <span className="min-[420px]:hidden">
              Only finished series — no waiting for a next season.{' '}
            </span>
            This product uses the TMDB API but is not endorsed or certified by
            TMDB.{' '}
            <a
              href="https://www.themoviedb.org/"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-zinc-100 underline decoration-zinc-500 underline-offset-2 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              aria-label="TMDB website"
            >
              themoviedb.org
            </a>
          </p>

          <span className="order-2 flex h-11 items-center self-center lg:order-none">
            <SuggestButton compact />
          </span>
        </div>
      </footer>
    </>
  );
}

export function SiteFooter() {
  const pathname = usePathname();
  const sticky = pathname !== null && STICKY_FOOTER_PATHS.has(pathname);

  useEffect(() => {
    document.documentElement.style.setProperty(
      '--footer-clearance',
      sticky ? 'var(--sticky-footer-h)' : '0px',
    );
  }, [sticky]);

  return sticky ? <StickyFooter /> : <StaticFooter />;
}
