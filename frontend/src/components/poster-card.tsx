import { BookmarkButton } from '@/components/bookmark-button';
import { imageUrl } from '@/lib/images';
import { ImageWithFallback } from '@/components/image-with-fallback';
import {
  SeriesGenreLine,
  SeriesGenreOverlay,
} from '@/components/series-genres';
import { WatchedButton } from '@/components/watched-button';
import { type SeriesSummary } from '@/lib/series-api';
import { MutedText } from '@/components/ui';
import { WorthScoreBadge } from '@/components/worth-score-badge';

interface PosterCardProps {
  series: SeriesSummary;
  showBookmark?: boolean;
  eager?: boolean;
  /**
   * 'medium' = horizontal card (small poster left, info right) for
   * the time planner: clearly distinct from the normal rail cards,
   * much shorter, so three results need far less scrolling.
   */
  layout?: 'normal' | 'medium';
}

export function PosterCard({
  series,
  showBookmark = true,
  eager = false,
  layout = 'normal',
}: PosterCardProps) {
  const medium = layout === 'medium';
  const posterUrl = series.posterPath
    ? imageUrl(series.posterPath, 'poster-card')
    : null;

  return (
    <article
      className={`v1-card group relative h-full overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.035]${medium ? ' flex' : ''}`}
    >
      <div
        className={`v1-poster relative aspect-[2/3] overflow-hidden bg-zinc-900${medium ? ' w-[104px] flex-none sm:w-[116px]' : ''}`}
      >
        {posterUrl ? (
          <ImageWithFallback
            eager={eager}
            src={posterUrl}
            alt={`${series.title} poster`}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
            className="v1-poster-img object-cover"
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
        {/* Genre chips need a wide poster; the medium card keeps the
            always-visible genre line in its info column instead. */}
        {medium ? null : (
          <SeriesGenreOverlay genres={series.genres ?? []} className="pr-12" />
        )}

        <WorthScoreBadge
          score={series.worthScore}
          className="absolute right-2 top-2 z-[2]"
        />
      </div>

      <div className={`space-y-1 p-3${medium ? ' min-w-0 flex-1' : ''}`}>
        <h3
          className={
            medium
              ? 'line-clamp-3 break-words text-[15px] font-semibold leading-5 text-zinc-100'
              : 'h-[6.25rem] break-words text-sm font-semibold leading-5 text-zinc-100 sm:h-[5rem] lg:h-[3.75rem]'
          }
        >
          {series.title}
        </h3>
        <p className="text-xs text-zinc-400">
          {series.firstAirYear ?? 'N/A'}
          {' · '}
          {series.type === 'MINISERIES' ? 'Miniseries' : 'Series'}
          {series.seasonCount > 0 ? (
            <>
              {' · '}
              {series.seasonCount}{' '}
              {series.seasonCount === 1 ? 'Season' : 'Seasons'}
            </>
          ) : null}
        </p>
        <SeriesGenreLine genres={series.genres ?? []} />
      </div>
    </article>
  );
}
