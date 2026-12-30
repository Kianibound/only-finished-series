'use client';

import { BookmarkButton } from '@/components/bookmark-button';
import { imageUrl } from '@/lib/images';
import { ImageWithFallback } from '@/components/image-with-fallback';
import {
  SeriesGenreLine,
  SeriesGenreOverlay,
} from '@/components/series-genres';
import { WatchedButton } from '@/components/watched-button';
import { type SeriesSummary } from '@/lib/series-api';
import { Button, Card, MutedText } from '@/components/ui';
import {
  isValidScore,
  spectrumTextColor,
  WorthScoreBadge,
} from '@/components/worth-score-badge';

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
    ? imageUrl(series.posterPath, 'poster-card')
    : null;
  const score = isValidScore(series.worthScore)
    ? series.worthScore.toFixed(1)
    : '—';

  return (
    <Card
      as="article"
      padding="none"
      className={`group flex h-full flex-col overflow-hidden${(series.genres ?? []).length > 0 ? ' has-genres' : ''}`}
    >
      <div className="relative aspect-[2/3] bg-zinc-900">
        {posterUrl ? (
          <ImageWithFallback
            src={posterUrl}
            alt={`${series.title} poster`}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="genre-blur-img object-cover"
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

        <span className="absolute bottom-2 left-2 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full border border-emerald-400/60 bg-black/75 text-sm font-semibold text-emerald-300">
          {number}
        </span>

        <BookmarkButton tmdbId={series.tmdbId} />
        <WatchedButton tmdbId={series.tmdbId} />
        <SeriesGenreOverlay genres={series.genres ?? []} className="px-12" />

        <WorthScoreBadge
          score={series.worthScore}
          star
          className="absolute right-2 top-2"
        />
      </div>

      <div className="flex flex-1 flex-col gap-1 p-3">
        <h3 className="line-clamp-2 min-h-[2.5rem] break-words text-sm font-semibold leading-5 text-zinc-100">
          {series.title}
        </h3>
        <p className="text-xs text-zinc-400">
          {series.firstAirYear ?? 'Year unknown'}
          {' · '}
          {series.type === 'MINISERIES' ? 'Miniseries' : 'Series'}
          {' · '}
          <span
            className="font-semibold"
            style={
              isValidScore(series.worthScore)
                ? { color: spectrumTextColor(series.worthScore) }
                : undefined
            }
          >
            ★ {score}
          </span>
        </p>
        <SeriesGenreLine genres={series.genres ?? []} />

        <div className="mt-auto grid grid-cols-2 items-stretch gap-2 pt-3">
          <WatchedButton
            tmdbId={series.tmdbId}
            variant="chip"
            fullWidth
            showFlag={false}
          />
          <Button
            variant="ghost"
            size="sm"
            hoverTone="red"
            type="button"
            onClick={() => onRemove(series.tmdbId)}
            disabled={removing}
            className="min-w-0 flex-1"
          >
            {removing ? 'Removing…' : 'Remove'}
          </Button>
        </div>
      </div>
    </Card>
  );
}
