import Link from 'next/link';
import { PosterCard } from '@/components/poster-card';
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
  const href = `/series/${buildSeriesSlugFromSeries(
    series.originalTitle,
    series.title,
    series.tmdbId,
  )}`;

  return (
    <Link
      href={href}
      className={`block rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${className}`}
    >
      <PosterCard series={series} showBookmark={showBookmark} />
    </Link>
  );
}
