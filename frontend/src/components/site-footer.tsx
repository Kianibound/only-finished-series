import Link from 'next/link';

/**
 * Slim always-visible footer bar. Home uses infinite scroll, so a normal
 * page-end footer is never reached there — this bar stays fixed at the
 * bottom (the full TMDB attribution footer still sits at page end where
 * it already was). Height is reserved by the root layout's bottom
 * padding, so it never covers page content.
 */
export function SiteFooter() {
  return (
    <footer className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[rgba(14,17,16,0.94)] pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-3 px-4">
        <p className="hidden min-w-0 truncate text-xs text-zinc-400 sm:block">
          Only finished series — no waiting for a next season.
        </p>
        <p className="min-w-0 truncate text-xs text-zinc-400 sm:hidden">
          Finished Series
        </p>
        <Link
          href="/suggest"
          className="nav-item relative inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-emerald-300/40 px-4 text-sm font-semibold text-emerald-300 transition hover:border-emerald-300 hover:text-emerald-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <span className="nav-lbl">Suggest a series to add</span>
        </Link>
      </div>
    </footer>
  );
}
