'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { TMDB_POSTER_BASE } from '@/lib/series-api';
import { buildSeriesSlugFromSeries } from '@/lib/series-slug';
import type { DuplicateSeries } from '@/lib/suggestions-api';

interface SuggestDuplicateModalProps {
  series: DuplicateSeries | null;
  onClose: () => void;
}

function subscribeToNothing(): () => void {
  return () => {};
}

export function SuggestDuplicateModal({
  series,
  onClose,
}: SuggestDuplicateModalProps) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const isClient = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );

  useEffect(() => {
    if (!series) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    closeRef.current?.focus();

    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [series, onClose]);

  if (!isClient || !series) {
    return null;
  }

  const posterUrl = series.posterPath
    ? `${TMDB_POSTER_BASE}${series.posterPath}`
    : null;
  const href = `/series/${buildSeriesSlugFromSeries(
    series.originalTitle,
    series.title,
    series.tmdbId,
  )}`;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-md rounded-2xl border border-zinc-700 bg-zinc-900 p-6 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        <h2 id={titleId} className="pr-8 text-lg font-semibold text-zinc-100">
          This series is already in our list
        </h2>
        <p className="mt-2 text-sm text-zinc-400">
          You can open its page to check whether it is the series you meant.
        </p>

        <Link
          href={href}
          className="mt-5 flex gap-4 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 transition hover:border-emerald-500"
        >
          <div className="relative aspect-[2/3] w-20 shrink-0 overflow-hidden rounded-lg bg-zinc-900">
            {posterUrl ? (
              <Image
                src={posterUrl}
                alt={`${series.title} poster`}
                fill
                sizes="80px"
                className="object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center px-1 text-center text-[10px] text-zinc-500">
                No poster
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-zinc-100">
              {series.title}
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              End year: {series.lastAirYear ?? 'N/A'}
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              Director: {series.director ?? 'Not listed'}
            </p>
            <p className="mt-1 text-xs text-amber-300">
              Rating:{' '}
              {series.voteAverage > 0 ? series.voteAverage.toFixed(1) : 'N/A'}
            </p>
            <p className="mt-2 text-xs font-medium text-emerald-300">
              View series →
            </p>
          </div>
        </Link>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
