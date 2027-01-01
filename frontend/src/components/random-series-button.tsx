'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError } from '@/lib/api-client';
import { preloadSeriesArtwork } from '@/lib/images';
import { navigateWithTransition } from '@/lib/page-transition';
import { fetchRandomSeries } from '@/lib/series-api';
import { buildSeriesSlugFromSeries } from '@/lib/series-slug';

interface RandomSeriesButtonProps {
  genre?: string;
  type?: string;
  minRating?: string;
  /** Strict worthScore floor (hero: above 7.5, never exactly 7.5). */
  aboveRating?: number;
  label?: string;
  className?: string;
}

export function RandomSeriesButton({
  genre,
  type,
  minRating,
  aboveRating,
  label = 'Suggest me a series',
  className = '',
}: RandomSeriesButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setLoading(true);
    setError(null);

    const rating = minRating ? Number(minRating) : undefined;

    try {
      const series = await fetchRandomSeries({
        genre: genre || undefined,
        type: type || undefined,
        minRating:
          rating !== undefined && Number.isFinite(rating) ? rating : undefined,
        aboveRating,
      });

      const href = `/series/${buildSeriesSlugFromSeries(
        series.originalTitle,
        series.title,
        series.tmdbId,
      )}`;
      preloadSeriesArtwork(series);
      navigateWithTransition(
        {
          href,
          title: series.title,
          backdropPath: series.backdropPath,
          originX: 50,
          originY: 50,
        },
        () => router.push(href),
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        // Honest fallback: never quietly suggest a weaker series.
        setError(
          aboveRating !== undefined
            ? `No series rated above ${aboveRating} match right now — try clearing the filters.`
            : 'No series match these filters.',
        );
      } else {
        setError('Could not pick a random series. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={handleClick}
        disabled={loading}
        className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full border border-emerald-300/35 bg-transparent px-6 py-3 text-[15px] font-semibold text-zinc-100 transition-[border-color,color,background-color,transform] duration-200 ease-out hover:border-[#eafff2] hover:bg-emerald-300/[0.07] hover:text-[#eafff2] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45"
      >
        {loading ? 'Picking…' : label}
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="h-[17px] w-[17px] shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m9 5 7 7-7 7" />
        </svg>
      </button>
      {error ? (
        <p className="mt-1 text-xs text-red-300" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
