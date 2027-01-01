'use client';

import Link from 'next/link';
import { BookmarkButton } from '@/components/bookmark-button';
import { ImageWithFallback } from '@/components/image-with-fallback';
import { SeriesGenreOverlay } from '@/components/series-genres';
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

/** Small data-chip icons (mockup A): facts read as data, not story. */
function ChipIcon({ path }: { path: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className="h-3.5 w-3.5 shrink-0 text-emerald-300"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

const CHIP_ICONS = {
  years: 'M4 5.5h12M4 5.5v9h12v-9M4 5.5V4m12 1.5V4M4 9h12',
  seasons: 'M10 3 17 6.5 10 10 3 6.5Z M3 10.5 10 14l7-3.5 M3 14l7 3.5 7-3.5',
  episodes: 'M6 4.5v11l9-5.5Z',
} as const;

function DataChip({
  icon,
  genre = false,
  children,
}: {
  icon?: keyof typeof CHIP_ICONS;
  genre?: boolean;
  children: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-[12.5px] font-bold leading-none ${
        genre
          ? 'border-emerald-300/40 bg-emerald-300/[0.1] text-emerald-200'
          : 'border-white/[0.14] bg-white/[0.05] text-zinc-100'
      }`}
    >
      {icon ? <ChipIcon path={CHIP_ICONS[icon]} /> : null}
      {children}
    </span>
  );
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
 * desktop, 150px mobile) with the hover genre chips
 * of every other card, beside an info column carrying the rank
 * badge, score with the bookmark/watched actions beside it (inline
 * variants of the shared buttons — clearly visible off the poster,
 * 40px touch targets, filled mint when active), title, data chips
 * (years/seasons/episodes/genres), a clamped overview excerpt, and the score source
 * pinned to the bottom. On narrow phones the score+actions cluster
 * wraps under the rank badge instead of squeezing. The title link
 * stretches over the whole card; the action buttons sit above it and
 * stop propagation, so they never navigate. Guest behavior matches
 * other cards (login modal), and bookmark/watched state comes from
 * the shared stores — one deduped fetch for the whole list, never
 * per card.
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
  const years = yearLabel(item);
  const episodes = `${item.episodeCount} ${
    item.episodeCount === 1 ? 'episode' : 'episodes'
  }`;
  const seasons =
    item.type === 'MINISERIES'
      ? 'Miniseries'
      : item.seasonCount > 1
        ? `${item.seasonCount} seasons`
        : null;
  const topThree = item.rank <= 3;
  // Defensive trim: a stale cached payload without the field, or a
  // series with no overview, renders no empty gap.
  const overview = item.overview?.trim() ?? '';

  return (
    <li className="h-full">
      <article
        className={`v1-card group relative flex h-full overflow-hidden rounded-xl border bg-white/[0.035] ${
          topThree
            ? 'border-emerald-300/30 hover:border-emerald-300/50'
            : 'border-white/[0.07]'
        }`}
      >
        <div className="v1-poster relative aspect-[2/3] w-[150px] shrink-0 overflow-hidden bg-zinc-900 sm:w-[216px]">
          {posterUrl ? (
            <ImageWithFallback
              src={posterUrl}
              alt={`${item.title} poster`}
              sizes="(max-width: 640px) 150px, 216px"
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

          {/* No corner buttons on the poster anymore, so the genre
              chips get the full poster width. */}
          <SeriesGenreOverlay genres={item.genres} />
        </div>

        <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span
              aria-hidden="true"
              className={`inline-flex h-9 min-w-11 shrink-0 items-center justify-center rounded-full border px-2.5 text-base font-extrabold tabular-nums ${
                topThree
                  ? 'border-emerald-300/60 bg-emerald-300/[0.12] text-emerald-200'
                  : 'border-white/15 bg-white/[0.05] text-zinc-300'
              }`}
            >
              #{item.rank}
            </span>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <WorthScoreBadge score={item.worthScore} size="md" />
              <BookmarkButton tmdbId={item.tmdbId} variant="inline" />
              <WatchedButton tmdbId={item.tmdbId} variant="inline" />
            </div>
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

          {/* Data chips (mockup A): hard facts neutral with icons,
              genres mint — one wrapping block, clearly not the
              overview text below. Missing facts simply omit their
              chip, leaving no empty gap. */}
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {years ? <DataChip icon="years">{years}</DataChip> : null}
            {seasons ? <DataChip icon="seasons">{seasons}</DataChip> : null}
            <DataChip icon="episodes">{episodes}</DataChip>
            {item.genres.slice(0, 3).map((genre) => (
              <DataChip key={genre.slug} genre>
                {genre.name}
              </DataChip>
            ))}
          </div>

          {overview ? (
            <p className="mt-2.5 line-clamp-2 text-[13px] leading-5 text-zinc-300 sm:line-clamp-3 sm:text-sm sm:leading-6 lg:line-clamp-4">
              {overview}
            </p>
          ) : null}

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
