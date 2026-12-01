'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError } from '@/lib/api-client';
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

      router.push(
        `/series/${buildSeriesSlugFromSeries(
          series.originalTitle,
          series.title,
          series.tmdbId,
        )}`,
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
        className="inline-flex items-center justify-center rounded-lg border border-emerald-500/60 bg-emerald-950/40 px-4 py-2 text-sm font-medium text-emerald-200 transition hover:bg-emerald-900/60 disabled:cursor-not-allowed disabled:opacity-60"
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
