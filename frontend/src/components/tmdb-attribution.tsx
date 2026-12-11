import { MutedText } from '@/components/ui';
export function TmdbAttribution() {
  return (
    <footer className="border-t border-white/5 bg-white/[0.025]">
      <MutedText
        size="xs"
        as="div"
        className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-6 text-center sm:flex-row sm:text-left"
      >
        <p>
          This product uses the TMDB API but is not endorsed or certified by
          TMDB.
        </p>
        <a
          href="https://www.themoviedb.org/"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 text-zinc-400 transition hover:text-zinc-200"
          aria-label="TMDB website"
        >
          <span className="rounded bg-emerald-500 px-2 py-1 text-[11px] font-bold tracking-wide text-zinc-950">
            TMDB
          </span>
          <span>TMDB</span>
        </a>
      </MutedText>
    </footer>
  );
}
