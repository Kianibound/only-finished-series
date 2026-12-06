import { BookmarkButton } from '@/components/bookmark-button';
import { ImageWithFallback } from '@/components/image-with-fallback';
import { WatchedButton } from '@/components/watched-button';
import { TMDB_POSTER_BASE, type SeriesSummary } from '@/lib/series-api';
import { Card, MutedText } from '@/components/ui';

interface PosterCardProps {
  series: SeriesSummary;
  showBookmark?: boolean;
}

export function PosterCard({ series, showBookmark = true }: PosterCardProps) {
  const posterUrl = series.posterPath
    ? `${TMDB_POSTER_BASE}${series.posterPath}`
    : null;

  return (
    <Card as="article" padding="none" className="overflow-hidden">
      <div className="relative aspect-[2/3] bg-zinc-900">
        {posterUrl ? (
          <ImageWithFallback
            src={posterUrl}
            alt={`${series.title} poster`}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
            className="object-cover"
            fallback={
              <MutedText
                size="xs"
                as="div"
                className="flex h-full items-center justify-center px-3 text-center"
              >
                No poster available
              </MutedText>
            }
          />
        ) : (
          <MutedText
            size="xs"
            as="div"
            className="flex h-full items-center justify-center px-3 text-center"
          >
            No poster available
          </MutedText>
        )}

        {showBookmark ? <BookmarkButton tmdbId={series.tmdbId} /> : null}
        <WatchedButton tmdbId={series.tmdbId} />

        {series.voteAverage > 0 ? (
          <span className="absolute right-2 top-2 rounded bg-black/75 px-2 py-1 text-xs font-semibold text-amber-300">
            {series.voteAverage.toFixed(1)}
          </span>
        ) : null}
      </div>

      <div className="space-y-1 p-3">
        <h3 className="h-[6.25rem] break-words text-sm font-semibold leading-5 text-zinc-100 sm:h-[5rem] lg:h-[3.75rem]">
          {series.title}
        </h3>
        <p className="text-xs text-zinc-400">
          {series.firstAirYear ?? 'N/A'}
          {' · '}
          {series.type === 'MINISERIES' ? 'Miniseries' : 'Series'}
        </p>
      </div>
    </Card>
  );
}
