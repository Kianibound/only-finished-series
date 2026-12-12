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
  label?: string;
  className?: string;
}

export function RandomSeriesButton({
  genre,
  type,
  minRating,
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
        setError('No series match these filters.');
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
        className="btn-shine inline-flex items-center justify-center rounded-[14px] bg-emerald-500 px-5 py-3 text-sm font-bold text-emerald-950 shadow-[0_10px_30px_rgba(135,169,149,0.35)] transition hover:-translate-y-0.5 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? 'Picking…' : label}
      </button>
      {error ? (
        <p className="mt-1 text-xs text-red-300" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
