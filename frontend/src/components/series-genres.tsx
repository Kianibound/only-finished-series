import type { GenreDetail } from '@/lib/series-api';

/**
 * Always-visible genre line for the card info box: at most two main
 * genres, one truncated line, fixed height so cards in a row stay aligned
 * even when a series has no genres.
 */
export function SeriesGenreLine({ genres }: { genres: GenreDetail[] }) {
  const label = genres
    .slice(0, 2)
    .map((genre) => genre.name)
    .join(' · ');

  return (
    <p
      className="h-4 truncate text-xs font-medium text-emerald-200/75"
      title={label || undefined}
    >
      {label || ' '}
    </p>
  );
}

interface SeriesGenreOverlayProps {
  genres: GenreDetail[];
  /** Extra padding so chips never slide under the card's corner buttons. */
  className?: string;
}

/**
 * All genres as light-glass chips over the poster, desktop hover (or
 * keyboard focus inside the card) only. Pure CSS, overlay only — no
 * layout shift, poster stays visible, chips stay readable.
 */
export function SeriesGenreOverlay({
  genres,
  className = '',
}: SeriesGenreOverlayProps) {
  if (genres.length === 0) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-2 bottom-2 z-[3] flex flex-wrap gap-1 opacity-0 motion-safe:translate-y-1 motion-safe:transition motion-safe:duration-300 [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-y-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100 ${className}`}
    >
      {genres.map((genre) => (
        <span
          key={genre.slug}
          className="rounded-full border border-white/25 bg-zinc-950/45 px-2 py-0.5 text-[11px] font-medium leading-4 text-white backdrop-blur-[3px]"
        >
          {genre.name}
        </span>
      ))}
    </div>
  );
}
