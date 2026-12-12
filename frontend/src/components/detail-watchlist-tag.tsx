'use client';

import { useCurrentUser } from '@/lib/use-current-user';
import { useWatchlistState } from '@/lib/watchlist-state';

/**
 * "In your watchlist" tag next to the Series/Ended tags on the detail
 * page. Appears only while the series is saved; removing it from the
 * watchlist (bookmark icon) makes the tag disappear again.
 */
export function DetailWatchlistTag({ tmdbId }: { tmdbId: number }) {
  const { user } = useCurrentUser();
  const { isSaved } = useWatchlistState(user?.id ?? null);

  if (!user || !isSaved(tmdbId)) {
    return null;
  }

  return (
    <span className="tag-in inline-flex h-[30px] items-center gap-1.5 rounded-full bg-watch px-3.5 text-[12.5px] font-extrabold text-watch-ink shadow-[0_8px_24px_-10px_var(--color-watch)]">
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="h-[13px] w-[13px]"
        fill="none"
        stroke="currentColor"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m5 12.5 4.5 4.5L19 7" />
      </svg>
      In your watchlist
    </span>
  );
}
