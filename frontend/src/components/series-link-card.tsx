import Link from 'next/link';
import { PosterCard } from '@/components/poster-card';
import type { SeriesSummary } from '@/lib/series-api';
import { buildSeriesSlug } from '@/lib/series-slug';

interface SeriesLinkCardProps {
  series: SeriesSummary;
  className?: string;
}

export function SeriesLinkCard({
  series,
  className = '',
}: SeriesLinkCardProps) {
  const href = `/series/${buildSeriesSlug(
    series.originalTitle || series.title,
    series.tmdbId,
  )}`;

  return (
    <Link
      href={href}
      className={`block rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${className}`}
    >
      <PosterCard series={series} />
    </Link>
  );
}
