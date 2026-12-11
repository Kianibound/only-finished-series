'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { MouseEvent } from 'react';
import { PosterCard } from '@/components/poster-card';
import { preloadBackdrop } from '@/lib/images';
import {
  navigateWithTransition,
  transitionOrigin,
} from '@/lib/page-transition';
import type { SeriesSummary } from '@/lib/series-api';
import { buildSeriesSlugFromSeries } from '@/lib/series-slug';

interface SeriesLinkCardProps {
  series: SeriesSummary;
  className?: string;
  showBookmark?: boolean;
}

export function SeriesLinkCard({
  series,
  className = '',
  showBookmark = true,
}: SeriesLinkCardProps) {
  const router = useRouter();
  const href = `/series/${buildSeriesSlugFromSeries(
    series.originalTitle,
    series.title,
    series.tmdbId,
  )}`;

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    // Keep native behavior for modified clicks (new tab, etc.).
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    event.preventDefault();
    navigateWithTransition(
      {
        href,
        title: series.title,
        backdropPath: series.backdropPath,
        ...transitionOrigin(event),
      },
      () => router.push(href),
    );
  }

  return (
    <Link
      href={href}
      onClick={handleClick}
      onMouseEnter={() => preloadBackdrop(series.backdropPath)}
      onFocus={() => preloadBackdrop(series.backdropPath)}
      onTouchStart={() => preloadBackdrop(series.backdropPath)}
      className={`block rounded-[18px] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${className}`}
    >
      <PosterCard series={series} showBookmark={showBookmark} />
    </Link>
  );
}
