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
 * All genres as glass chips over the poster, desktop hover (or
 * keyboard focus inside the card) only. Pure CSS, overlay only — no
 * layout shift. Chips are sized to be noticed (13px semibold, roomy
 * padding) with a dark glass fill, so they read clearly on the
 * untouched poster — the poster itself is never blurred (removed
 * 2027-01-01; it made the artwork look damaged). Mobile never sees
 * the overlay.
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
      className={`pointer-events-none absolute inset-x-2.5 bottom-2.5 z-[3] flex flex-wrap gap-1.5 opacity-0 motion-safe:translate-y-1 motion-safe:transition motion-safe:duration-300 [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-y-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100 ${className}`}
    >
      {genres.map((genre) => (
        <span
          key={genre.slug}
          className="rounded-full border border-white/30 bg-zinc-950/75 px-2.5 py-1 text-[13px] font-semibold leading-[18px] text-white shadow-[0_4px_14px_rgba(0,0,0,0.35)] backdrop-blur-[4px]"
        >
          {genre.name}
        </span>
      ))}
    </div>
  );
}
