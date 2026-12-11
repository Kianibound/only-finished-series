'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import type { MouseEvent } from 'react';
import { PosterCard } from '@/components/poster-card';
import {
  observeIdleWashPrefetch,
  preloadSeriesArtwork,
  seriesArtworkPreloadProps,
} from '@/lib/images';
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
  const linkRef = useRef<HTMLAnchorElement>(null);

  // While the browser is idle, warm this card's transition/detail wash
  // image once the card is on screen, so clicks are instant even
  // without a hover first. No-op on Save-Data / 2g (see lib/images).
  useEffect(
    () => observeIdleWashPrefetch(linkRef.current, series.backdropPath),
    [series.backdropPath],
  );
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
    preloadSeriesArtwork(series);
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
      ref={linkRef}
      href={href}
      onClick={handleClick}
      {...seriesArtworkPreloadProps(series)}
      className={`block rounded-[18px] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${className}`}
    >
      <PosterCard series={series} showBookmark={showBookmark} />
    </Link>
  );
}
