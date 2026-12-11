import type { Metadata } from 'next';
import { preload } from 'react-dom';
import { notFound } from 'next/navigation';
import { BackToHome } from '@/components/back-to-home';
import { BookmarkButton } from '@/components/bookmark-button';
import { CommentsSection } from '@/components/comments-section';
import { CreditRail } from '@/components/credit-rail';
import { ImageWithFallback } from '@/components/image-with-fallback';
import { Rail } from '@/components/rail';
import { ReportNotFinishedButton } from '@/components/report-not-finished-button';
import { SeasonList } from '@/components/season-list';
import { SiteHeader } from '@/components/site-header';
import { TmdbAttribution } from '@/components/tmdb-attribution';
import { TrailerPlayer } from '@/components/trailer-player';
import { VerdictSection } from '@/components/verdict-section';
import { WatchedButton } from '@/components/watched-button';
import {
  fetchInitialComments,
  fetchSeriesDetail,
  fetchSimilarSeries,
  type SeriesDetail,
} from '@/lib/series-detail-data';
import {
  buildSeriesSlugFromSeries,
  parseSeriesTmdbId,
} from '@/lib/series-slug';
import { imageUrl } from '@/lib/images';
import { getSiteUrl } from '@/lib/site-url';
import { Badge, MutedText, PageTitle, SectionTitle } from '@/components/ui';

export const instant = false;

// Caching lives in the data functions (series-detail-data.ts) via
// 'use cache' + cacheLife('hours'): route-segment `revalidate` is not
// compatible with cacheComponents. User-specific parts (comments, verdict,
// watchlist, report) are client components and stay live.

interface SeriesDetailPageProps {
  params: Promise<{ slug: string }>;
}

function yearRange(series: SeriesDetail): string {
  if (series.firstAirYear && series.lastAirYear) {
    return `${series.firstAirYear}â€“${series.lastAirYear}`;
  }

  if (series.firstAirYear) {
    return `${series.firstAirYear}â€“present`;
  }

  return 'Year unknown';
}

function seriesMetaTitle(series: SeriesDetail): string {
  return series.firstAirYear
    ? `${series.title} (${series.firstAirYear})`
    : series.title;
}

function seriesMetaDescription(series: SeriesDetail): string {
  const text = series.overview.replace(/\s+/g, ' ').trim();

  if (!text) {
    return `Details, seasons, cast, trailer and comments for ${series.title}.`;
  }

  return text.length > 160 ? `${text.slice(0, 157).trimEnd()}…` : text;
}

export async function generateMetadata({
  params,
}: SeriesDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const tmdbId = parseSeriesTmdbId(slug);

  if (!tmdbId) {
    return { title: 'Series not found' };
  }

  const series = await fetchSeriesDetail(tmdbId);

  if (!series) {
    return { title: 'Series not found' };
  }

  const canonicalPath = `/series/${buildSeriesSlugFromSeries(
    series.originalTitle,
    series.title,
    series.tmdbId,
  )}`;
  const title = seriesMetaTitle(series);
  const description = seriesMetaDescription(series);
  const image = imageUrl(series.posterPath, 'poster-lg') ?? '/hero.jpg';

  return {
    title,
    description,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      type: 'video.tv_show',
      title: `${title} | Finished Series`,
      description,
      url: canonicalPath,
      images: [
        {
          url: image,
          alt: `${series.title} poster`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | Finished Series`,
      description,
      images: [image],
    },
  };
}

export default async function SeriesDetailPage({
  params,
}: SeriesDetailPageProps) {
  const { slug } = await params;
  const tmdbId = parseSeriesTmdbId(slug);

  if (!tmdbId) {
    notFound();
  }

  const [series, comments, similar] = await Promise.all([
    fetchSeriesDetail(tmdbId),
    fetchInitialComments(tmdbId),
    fetchSimilarSeries(tmdbId),
  ]);

  if (!series) {
    notFound();
  }

  const canonicalSlug = buildSeriesSlugFromSeries(
    series.originalTitle,
    series.title,
    series.tmdbId,
  );

  const posterUrl = imageUrl(series.posterPath, 'poster-lg');
  // Wash preset (780px), not the 1280px backdrop: this banner renders at
  // 40% opacity under a gradient mask, so the smaller file is visually
  // identical and arrives much sooner. It is also the exact URL the
  // page transition revealed and hover/idle preload warmed.
  const backdropUrl = imageUrl(series.backdropPath, 'wash');
  // Start the above-the-fold artwork before the browser parses down to
  // the <img> tags: banner first (it is the page-transition image,
  // usually already cached), poster second. Both high priority.
  if (backdropUrl) {
    preload(backdropUrl, { as: 'image', fetchPriority: 'high' });
  }
  if (posterUrl) {
    preload(posterUrl, { as: 'image', fetchPriority: 'high' });
  }
  const hasOriginalTitle =
    series.originalTitle.trim() !== '' &&
    series.originalTitle.trim() !== series.title.trim();

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'TVSeries',
    name: series.title,
    ...(hasOriginalTitle ? { alternateName: series.originalTitle } : {}),
    ...(series.overview.trim() ? { description: series.overview.trim() } : {}),
    url: `${getSiteUrl()}/series/${canonicalSlug}`,
    ...(posterUrl ? { image: posterUrl } : {}),
    ...(series.genres.length > 0
      ? { genre: series.genres.map((genre) => genre.name) }
      : {}),
    numberOfSeasons: series.seasonCount,
    ...(series.voteCount > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(series.voteAverage.toFixed(1)),
            ratingCount: series.voteCount,
            bestRating: 10,
            worstRating: 0,
          },
        }
      : {}),
  };

  return (
    <div className="min-h-screen">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <SiteHeader />

      <main className="relative mx-auto max-w-6xl px-4 py-8">
        {backdropUrl ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[440px] overflow-hidden [mask-image:linear-gradient(to_bottom,black_55%,transparent)]"
          >
            {/* Same proxy URL the page transition revealed, so it is
                already in the browser cache when the detail opens. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={backdropUrl}
              alt=""
              fetchPriority="high"
              decoding="async"
              className="h-full w-full object-cover object-[center_25%] opacity-40"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-zinc-950/30 via-zinc-950/55 to-zinc-950" />
          </div>
        ) : null}
        <BackToHome variant="inline" label="Back to series" />

        <div className="mt-6 grid gap-8 md:grid-cols-[320px_1fr]">
          <div className="mx-auto w-full max-w-[320px]">
            <div className="relative aspect-[2/3] overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900">
              {posterUrl ? (
                <ImageWithFallback
                  src={posterUrl}
                  alt={`${series.title} poster`}
                  priority
                  sizes="(max-width: 768px) 80vw, 320px"
                  className="object-cover"
                  fallback={
                    <div className="flex h-full items-center justify-center px-4 text-center text-sm text-zinc-400">
                      No poster available
                    </div>
                  }
                />
              ) : (
                <div className="flex h-full items-center justify-center px-4 text-center text-sm text-zinc-400">
                  No poster available
                </div>
              )}
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-sm font-medium tracking-wide text-emerald-400">
                {series.type === 'MINISERIES' ? 'Miniseries' : 'Series'}
              </p>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold text-white ${
                  series.status === 'CANCELED'
                    ? 'bg-orange-600'
                    : 'bg-emerald-600'
                }`}
              >
                {series.status === 'CANCELED' ? 'Canceled' : 'Ended'}
              </span>
            </div>
            <h1 className="mt-1 break-words text-3xl font-bold tracking-tight sm:text-4xl">
              {series.title}
            </h1>
            {hasOriginalTitle ? (
              <p className="mt-1 text-sm text-zinc-400">
                {series.originalTitle}
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <BookmarkButton tmdbId={series.tmdbId} variant="detail" />
              <WatchedButton tmdbId={series.tmdbId} variant="detail" />
            </div>
            <MutedText
              as="div"
              className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2"
            >
              <span className="font-semibold text-amber-300">
                {series.voteAverage.toFixed(1)} / 10
              </span>
              <span>{series.voteCount.toLocaleString()} votes</span>
              <span>{yearRange(series)}</span>
              <span>
                {series.seasonCount}{' '}
                {series.seasonCount === 1 ? 'season' : 'seasons'}
              </span>
              <span>
                {series.episodeCount}{' '}
                {series.episodeCount === 1 ? 'episode' : 'episodes'}
              </span>
            </MutedText>

            {series.genres.length > 0 || series.networks.length > 0 ? (
              <div className="mt-5 flex flex-wrap gap-2">
                {series.genres.map((genre) => (
                  <Badge size="md" key={genre.slug}>
                    {genre.name}
                  </Badge>
                ))}
                {series.networks.map((network) => (
                  <Badge tone="emerald" size="md" key={network.slug}>
                    {network.name}
                  </Badge>
                ))}
              </div>
            ) : null}

            <section className="mt-8">
              <SectionTitle>Synopsis</SectionTitle>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-zinc-300">
                {series.overview.trim() || 'No synopsis available.'}
              </p>
            </section>

            <VerdictSection tmdbId={series.tmdbId} />

            <ReportNotFinishedButton tmdbId={series.tmdbId} />

            {series.trailer ? (
              <section className="mt-8" aria-labelledby="trailer-heading">
                <SectionTitle id="trailer-heading">Trailer</SectionTitle>
                <TrailerPlayer title={series.title} trailer={series.trailer} />
              </section>
            ) : null}
          </div>
        </div>

        <CreditRail credits={series.credits} />

        <section className="mt-12" aria-labelledby="seasons-heading">
          <PageTitle as="h2" id="seasons-heading">
            Seasons
          </PageTitle>
          <div className="mt-4">
            <SeasonList seasons={series.seasons} />
          </div>
        </section>

        {similar.length > 0 ? (
          <Rail title="Similar series" series={similar} />
        ) : null}

        <CommentsSection tmdbId={series.tmdbId} initialData={comments} />
      </main>

      <TmdbAttribution />
    </div>
  );
}
