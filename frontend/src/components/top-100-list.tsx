'use client';

import Link from 'next/link';
import { ImageWithFallback } from '@/components/image-with-fallback';
import { MutedText } from '@/components/ui';
import { isValidScore, WorthScoreBadge } from '@/components/worth-score-badge';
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

function Top100Row({ item }: { item: TopRankedSeriesItem }) {
  const posterUrl = item.posterPath ? imageUrl(item.posterPath, 'thumb') : null;
  const href = `/series/${buildSeriesSlugFromSeries(
    item.originalTitle,
    item.title,
    item.tmdbId,
  )}`;
  const meta = [
    yearLabel(item),
    item.genres
      .slice(0, 2)
      .map((genre) => genre.name)
      .join(' · ') || null,
    seasonsEpisodesLabel(item),
  ]
    .filter(Boolean)
    .join(' · ');
  const topThree = item.rank <= 3;

  return (
    <li>
      <Link
        href={href}
        {...seriesArtworkPreloadProps(item)}
        aria-label={`Rank ${item.rank}: ${item.title}${isValidScore(item.worthScore) ? `, worth-watching score ${item.worthScore.toFixed(1)}` : ''}`}
        className={`group flex items-center gap-3 rounded-xl border px-3 py-2.5 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:gap-4 sm:px-4 ${
          topThree
            ? 'border-emerald-300/30 bg-emerald-300/[0.05] hover:border-emerald-300/50'
            : 'border-white/[0.07] bg-white/[0.035] hover:border-white/20'
        }`}
      >
        <span
          aria-hidden="true"
          className={`w-9 shrink-0 text-center text-lg font-extrabold tabular-nums sm:w-11 sm:text-xl ${
            topThree ? 'text-emerald-300' : 'text-zinc-500'
          }`}
        >
          {item.rank}
        </span>

        <span className="relative aspect-[2/3] w-11 shrink-0 overflow-hidden rounded-md bg-zinc-900 sm:w-[52px]">
          {posterUrl ? (
            <ImageWithFallback
              src={posterUrl}
              alt=""
              sizes="52px"
              className="object-cover"
              fallback={
                <MutedText
                  size="xs"
                  as="span"
                  className="flex h-full items-center justify-center px-1 text-center"
                >
                  No poster
                </MutedText>
              }
            />
          ) : (
            <MutedText
              size="xs"
              as="span"
              className="flex h-full items-center justify-center px-1 text-center"
            >
              No poster
            </MutedText>
          )}
        </span>

        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-zinc-100 group-hover:text-white sm:text-base">
            {item.title}
          </span>
          <span className="mt-0.5 block truncate text-xs text-zinc-400 sm:text-[13px]">
            {meta}
          </span>
          <span className="mt-0.5 block truncate text-[11px] text-zinc-500 sm:text-xs">
            {sourceLabel(item)}
          </span>
        </span>

        <WorthScoreBadge score={item.worthScore} className="shrink-0" />
      </Link>
    </li>
  );
}

/**
 * Ranked rows for one Top 100 tab. Data arrives from the server (both
 * tabs in one cached response), so switching tabs never refetches.
 */
export function Top100List({ items }: { items: TopRankedSeriesItem[] }) {
  return (
    <ol className="mt-5 space-y-2">
      {items.map((item) => (
        <Top100Row key={item.tmdbId} item={item} />
      ))}
    </ol>
  );
}
