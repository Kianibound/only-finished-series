'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

/**
 * Site footer, two parts that read as one:
 *
 * 1. Static merged footer at the end of every page — brand + tagline,
 *    TMDB attribution, Suggest button — with real padding on every side.
 * 2. Slim fixed bar pinned to the viewport bottom so Suggest stays
 *    reachable during infinite scroll. While page content is still
 *    passing underneath it the bar is frosted (translucent graphite +
 *    backdrop blur, content visible behind it); once the static footer
 *    itself scrolls into view — the real page end — the bar turns fully
 *    opaque solid graphite, so the two parts sit together as one solid
 *    footer block instead of a glass strip floating over it.
 *
 * The bar's height is the `--sticky-footer-h` token (globals.css);
 * layout.tsx pads the body by that height + safe-area inset, so the
 * bar never covers page content, and BackToTop / toasts offset above it.
 * The sticky bar deliberately carries only the short tagline + Suggest:
 * TMDB attribution lives once, in the static footer.
 */
export function SiteFooter() {
  const staticFooterRef = useRef<HTMLElement>(null);
  const stickyBarRef = useRef<HTMLDivElement>(null);
  const [atPageEnd, setAtPageEnd] = useState(false);

  useEffect(() => {
    const sentinel = staticFooterRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') {
      // No observer: solid is the safe resting state.
      setAtPageEnd(true);
      return;
    }

    // Bottom rootMargin shrinks the viewport by the bar's measured
    // height (token + safe-area inset), so "page end" means the static
    // footer is visible in the area above the bar, not merely hidden
    // underneath it. The observer only fires on crossings, so
    // infinite-scroll appends that push the footer back down flip the
    // bar back to frosted with no scroll listener and no jank.
    const barHeight = stickyBarRef.current?.offsetHeight ?? 64;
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
      <footer
        ref={staticFooterRef}
        className="mt-10 border-t border-white/[0.09] bg-white/[0.025]"
      >
        <div className="mx-auto grid max-w-7xl items-center gap-7 px-4 py-9 sm:px-8 md:grid-cols-[1.2fr_1.4fr_auto] md:gap-9">
          <div>
            <p className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-zinc-100">
              <span
                aria-hidden="true"
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-[11px] text-emerald-950"
              >
                ▶
              </span>
              Finished Series
            </p>
            <p className="mt-2.5 max-w-xs text-sm leading-relaxed text-zinc-400">
              Only finished series — no waiting for a next season.
            </p>
          </div>

          <div className="text-[13px] leading-relaxed text-zinc-400">
            <p>
              This product uses the TMDB API but is not endorsed or certified by
              TMDB.
            </p>
            <a
              href="https://www.themoviedb.org/"
              target="_blank"
              rel="noreferrer"
              className="mt-2.5 inline-flex items-center gap-2 text-zinc-400 transition hover:text-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              aria-label="TMDB website"
            >
              <span className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-extrabold tracking-wide text-emerald-950">
                TMDB
              </span>
              <span>themoviedb.org</span>
            </a>
          </div>

          <Link
            href="/suggest"
            className="inline-flex min-h-11 w-full items-center justify-center whitespace-nowrap rounded-full border border-emerald-300/55 px-6 py-3 text-sm font-bold text-emerald-300 transition hover:border-emerald-200 hover:bg-emerald-300/[0.08] hover:text-emerald-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 md:w-auto"
          >
            Suggest a series to add
          </Link>
        </div>
      </footer>

      {/* Slim fixed bar. Not a second <footer> landmark: it is a quick
          action strip, and the static footer above is the contentinfo. */}
      <div
        ref={stickyBarRef}
        className={`sticky-footer-bar fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] ${
          atPageEnd
            ? 'border-white/[0.09] bg-zinc-900'
            : 'border-white/10 bg-zinc-950/55 backdrop-blur-md backdrop-saturate-150'
        }`}
      >
        <div className="mx-auto flex h-[var(--sticky-footer-h)] max-w-7xl items-center justify-between gap-3 px-4 sm:gap-6 sm:px-8">
          <p className="flex min-w-0 items-center gap-2.5 text-[13px] font-semibold text-zinc-200 sm:text-sm">
            <span
              aria-hidden="true"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-[10px] text-emerald-950"
            >
              ▶
            </span>
            <span className="truncate">
              Only finished series — no waiting for a next season.
            </span>
          </p>
          <Link
            href="/suggest"
            className="inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-emerald-300/55 bg-emerald-300/[0.08] px-4 py-2 text-sm font-bold text-emerald-300 transition hover:border-emerald-200 hover:bg-emerald-300/[0.14] hover:text-emerald-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:px-6"
          >
            Suggest a series to add
          </Link>
        </div>
      </div>
    </>
  );
}
