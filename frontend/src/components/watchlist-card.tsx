'use client';

import { PosterCard } from '@/components/poster-card';
import type { SeriesSummary } from '@/lib/series-api';

interface WatchlistCardProps {
  series: SeriesSummary;
  removing: boolean;
  onRemove: (tmdbId: number) => void;
}

export function WatchlistCard({
  series,
  removing,
  onRemove,
}: WatchlistCardProps) {
  return (
    <div className="space-y-2">
      <PosterCard series={series} />
      <button
        type="button"
        onClick={() => onRemove(series.tmdbId)}
        disabled={removing}
        className="w-full rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 transition hover:border-red-500 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {removing ? 'Removing…' : 'Remove'}
      </button>
    </div>
  );
}
