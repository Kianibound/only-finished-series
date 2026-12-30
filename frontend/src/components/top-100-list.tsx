'use client';

import Link from 'next/link';
import { BookmarkButton } from '@/components/bookmark-button';
import { ImageWithFallback } from '@/components/image-with-fallback';
import {
  SeriesGenreLine,
  SeriesGenreOverlay,
} from '@/components/series-genres';
import { MutedText } from '@/components/ui';
import { isValidScore, WorthScoreBadge } from '@/components/worth-score-badge';
import { WatchedButton } from '@/components/watched-button';
import { imageUrl, seriesArtworkPreloadProps } from '@/lib/images';
import type { TopRankedSeriesItem } from '@/lib/series-api';
import { buildSeriesSlugFromSeries } from '@/lib/series-slug';

function yearLabel(item: TopRankedSeriesItem): string | null {
  if (item.firstAirYear === null) {
    return null;
  }

  if (item.lastAirYear !== null && item.lastAirYear !== item.firstAirYear) {
    return `${item.firstAirYear}–${item.lastAirYear}`;
  }

  return String(item.firstAirYear);
}

function seasonsEpisodesLabel(item: TopRankedSeriesItem): string {
  const episodes = `${item.episodeCount} ${
    item.episodeCount === 1 ? 'episode' : 'episodes'
  }`;

  if (item.type === 'MINISERIES' || item.seasonCount <= 1) {
    return episodes;
  }

  return `${item.seasonCount} seasons · ${episodes}`;
}

function sourceLabel(item: TopRankedSeriesItem): string {
  const external = item.sources
    .map((source) => (source === 'imdb' ? 'IMDb' : 'TMDB'))
    .join(' + ');
  const parts = [external ? `Based on ${external}` : 'Based on site scores'];

  if (item.siteScoreCount > 0) {
    parts.push(
      `${item.siteScoreCount.toLocaleString('en-US')} site ${
        item.siteScoreCount === 1 ? 'score' : 'scores'
      }`,
    );
  }

  return parts.join(' · ');
}

/**
 * One ranked card: poster at the normal rail-card width (216px
 * desktop, 150px mobile) with the same bookmark/watched actions,
 * hover genre chips, and whisper blur as every other card, beside an
 * info column carrying the rank badge, score, source, genres, years,
 * and seasons/episodes. The title link stretches over the whole
 * card; the action buttons sit above it and stop propagation, so
 * they never navigate. Guest behavior matches other cards (login
 * modal), and bookmark/watched state comes from the shared stores —
 * one deduped fetch for the whole list, never per card.
 */
function Top100Card({ item }: { item: TopRankedSeriesItem }) {
  const posterUrl = item.posterPath
    ? imageUrl(item.posterPath, 'poster-card')
    : null;
  const href = `/series/${buildSeriesSlugFromSeries(
    item.originalTitle,
    item.title,
    item.tmdbId,
  )}`;
  const meta = [
    yearLabel(item),
    item.type === 'MINISERIES' ? 'Miniseries' : 'Series',
    seasonsEpisodesLabel(item),
  ]
    .filter(Boolean)
    .join(' · ');
  const topThree = item.rank <= 3;
  const hasGenres = item.genres.length > 0;

  return (
    <li className="h-full">
      <article
        className={`v1-card group relative flex h-full overflow-hidden rounded-xl border bg-white/[0.035] ${
          topThree
            ? 'border-emerald-300/30 hover:border-emerald-300/50'
            : 'border-white/[0.07]'
        }${hasGenres ? ' has-genres' : ''}`}
      >
        <div className="v1-poster relative aspect-[2/3] w-[150px] shrink-0 overflow-hidden bg-zinc-900 sm:w-[216px]">
          {posterUrl ? (
            <ImageWithFallback
              src={posterUrl}
              alt={`${item.title} poster`}
              sizes="(max-width: 640px) 150px, 216px"
              className="v1-poster-img genre-blur-img object-cover"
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

          <BookmarkButton tmdbId={item.tmdbId} />
          <WatchedButton tmdbId={item.tmdbId} />
          <SeriesGenreOverlay genres={item.genres} className="pr-12" />
        </div>

        <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <span
              aria-hidden="true"
              className={`inline-flex h-9 min-w-11 items-center justify-center rounded-full border px-2.5 text-base font-extrabold tabular-nums ${
                topThree
                  ? 'border-emerald-300/60 bg-emerald-300/[0.12] text-emerald-200'
                  : 'border-white/15 bg-white/[0.05] text-zinc-300'
              }`}
            >
              #{item.rank}
            </span>
            <WorthScoreBadge score={item.worthScore} size="md" />
          </div>

          <h2 className="mt-3 line-clamp-3 break-words text-lg font-semibold leading-6 text-zinc-100 sm:text-xl sm:leading-7">
            <Link
              href={href}
              {...seriesArtworkPreloadProps(item)}
              aria-label={`Rank ${item.rank}: ${item.title}${isValidScore(item.worthScore) ? `, worth-watching score ${item.worthScore.toFixed(1)}` : ''}`}
              className="rounded outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              {item.title}
            </Link>
          </h2>

          <p className="mt-1.5 text-sm text-zinc-400">{meta}</p>
          <div className="mt-1">
            <SeriesGenreLine genres={item.genres} />
          </div>

          <p className="mt-auto pt-4 text-xs text-zinc-500 sm:text-[13px]">
            {sourceLabel(item)}
          </p>
        </div>
      </article>
    </li>
  );
}

/**
 * Ranked cards for one Top 100 tab: two per row on desktop, one per
 * row on mobile. Data arrives from the server (both tabs in one
 * cached response), so switching tabs never refetches.
 */
export function Top100List({ items }: { items: TopRankedSeriesItem[] }) {
  return (
    <ol className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
      {items.map((item) => (
        <Top100Card key={item.tmdbId} item={item} />
      ))}
    </ol>
  );
}
