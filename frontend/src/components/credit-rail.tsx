'use client';

import { useRef } from 'react';
import { ImageWithFallback } from '@/components/image-with-fallback';
import type { CreditDetail } from '@/lib/series-detail-data';

const TMDB_PROFILE_BASE = 'https://image.tmdb.org/t/p/w185';

interface CreditRailProps {
  credits: CreditDetail[];
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) {
    return '??';
  }

  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function creditRole(credit: CreditDetail): string {
  if (credit.role === 'CAST') {
    return credit.character?.trim() || 'Cast';
  }

  if (credit.role === 'DIRECTOR') {
    return 'Director';
  }

  if (credit.role === 'WRITER') {
    return 'Writer';
  }

  return 'Creator';
}

export function CreditRail({ credits }: CreditRailProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  if (credits.length === 0) {
    return null;
  }

  function scroll(direction: -1 | 1) {
    const scroller = scrollerRef.current;

    if (!scroller) {
      return;
    }

    scroller.scrollBy({
      left: direction * Math.max(240, scroller.clientWidth * 0.8),
      behavior: 'smooth',
    });
  }

  return (
    <section className="mt-10" aria-labelledby="cast-crew-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="cast-crew-heading"
          className="text-xl font-bold tracking-tight sm:text-2xl"
        >
          Cast &amp; Crew
        </h2>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => scroll(-1)}
            aria-label="Scroll Cast &amp; Crew left"
            className="hidden h-9 w-9 items-center justify-center rounded-full border border-zinc-700 text-zinc-300 transition hover:border-emerald-500 hover:text-white md:inline-flex"
          >
            {'\u2190'}
          </button>
          <button
            type="button"
            onClick={() => scroll(1)}
            aria-label="Scroll Cast &amp; Crew right"
            className="hidden h-9 w-9 items-center justify-center rounded-full border border-zinc-700 text-zinc-300 transition hover:border-emerald-500 hover:text-white md:inline-flex"
          >
            {'\u2192'}
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="mt-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {credits.map((credit) => {
          const profileUrl = credit.profilePath
            ? `${TMDB_PROFILE_BASE}${credit.profilePath}`
            : null;

          return (
            <div
              key={`${credit.role}-${credit.name}-${credit.character ?? ''}`}
              className="w-24 flex-none snap-start text-center sm:w-28"
            >
              <div className="relative mx-auto aspect-square w-20 overflow-hidden rounded-full border border-zinc-800 bg-zinc-900 sm:w-24">
                {profileUrl ? (
                  <ImageWithFallback
                    src={profileUrl}
                    alt={`${credit.name} profile photo`}
                    sizes="96px"
                    className="object-cover"
                    fallback={
                      <div className="flex h-full items-center justify-center text-lg font-semibold text-zinc-500">
                        {initials(credit.name)}
                      </div>
                    }
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-lg font-semibold text-zinc-500">
                    {initials(credit.name)}
                  </div>
                )}
              </div>

              <p className="mt-2 line-clamp-2 text-sm font-semibold text-zinc-100">
                {credit.name}
              </p>
              <p className="mt-1 line-clamp-2 text-xs text-zinc-400">
                {creditRole(credit)}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
