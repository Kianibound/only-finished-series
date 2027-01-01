import Link from 'next/link';

/**
 * The one site footer (mockup A): static three-column bar at the end
 * of every page — brand + tagline, TMDB attribution, Suggest button —
 * with real padding on every side. Replaces the old fixed slim bar
 * plus the separate page-end TMDB footer, so nothing is duplicated
 * and nothing covers page content. Trade-off, chosen with model A:
 * on infinite-scroll home the Suggest button lives at the page end
 * instead of always on screen.
 */
export function SiteFooter() {
  return (
    <footer className="mt-10 border-t border-white/[0.09] bg-white/[0.025] pb-[env(safe-area-inset-bottom)]">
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
  );
}
