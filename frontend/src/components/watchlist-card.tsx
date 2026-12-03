'use client';

import Image from 'next/image';
import { PosterCard } from '@/components/poster-card';
import { WatchedButton } from '@/components/watched-button';
import { TMDB_POSTER_BASE, type SeriesSummary } from '@/lib/series-api';

interface WatchlistCardProps {
  series: SeriesSummary;
  number: number;
  removing: boolean;
  onRemove: (tmdbId: number) => void;
}

export function WatchlistCard({
  series,
  number,
  removing,
  onRemove,
}: WatchlistCardProps) {
  const posterUrl = series.posterPath
    ? `${TMDB_POSTER_BASE}${series.posterPath}`
    : null;
  const score = series.voteAverage > 0 ? series.voteAverage.toFixed(1) : '—';

  return (
    <>
      <div className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3 sm:hidden">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-700/60 bg-emerald-950/40 text-sm font-semibold text-emerald-300">
          {number}
        </span>

        <div className="relative h-20 w-14 shrink-0 overflow-hidden rounded-md bg-zinc-900">
          {posterUrl ? (
            <Image
              src={posterUrl}
              alt=""
              fill
              sizes="56px"
              className="object-cover"
            />
          ) : (
            <span className="flex h-full items-center justify-center px-1 text-center text-[10px] text-zinc-500">
              No poster
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-zinc-100">
            {series.title}
          </p>
          <p className="mt-0.5 text-xs text-zinc-400">
            {series.firstAirYear ?? 'Year unknown'}
          </p>
          <button
            type="button"
            onClick={() => onRemove(series.tmdbId)}
            disabled={removing}
            className="mt-2 text-xs text-zinc-500 transition hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {removing ? 'Removing…' : 'Remove'}
          </button>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1 text-right">
          <span className="block text-base font-semibold text-amber-300">
            {score}
          </span>
          <span className="block text-[10px] uppercase tracking-wide text-zinc-500">
            score
          </span>
          <WatchedButton tmdbId={series.tmdbId} variant="compact" />
        </div>
      </div>

      <div className="hidden space-y-2 sm:block">
        <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-emerald-700/60 bg-emerald-950/40 text-xs font-semibold text-emerald-300">
          {number}
        </span>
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
    </>
  );
}
