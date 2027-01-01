import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { preload } from 'react-dom';
import { notFound } from 'next/navigation';
import { BackToHome } from '@/components/back-to-home';
import { BookmarkButton } from '@/components/bookmark-button';
import { CommentsSection } from '@/components/comments-section';
import { CreditRail } from '@/components/credit-rail';
import { EpisodeRatingsChart } from '@/components/episode-ratings-chart';
import { isValidScore, spectrumColor } from '@/components/worth-score-badge';
import { DetailNetworks } from '@/components/detail-networks';
import { DetailWatchlistTag } from '@/components/detail-watchlist-tag';
import { Reveal } from '@/components/reveal';
import { DetailBannerImage } from '@/components/detail-banner-image';
import { ImageWithFallback } from '@/components/image-with-fallback';
import { Rail } from '@/components/rail';
import { ReportNotFinishedButton } from '@/components/report-not-finished-button';
import { SeasonList } from '@/components/season-list';
import { SiteHeader } from '@/components/site-header';
import { TrailerPlayer } from '@/components/trailer-player';
import { VerdictSection } from '@/components/verdict-section';
import { DetailInsightsStrip } from '@/components/detail-insights-strip';
import { DetailWatchedButton } from '@/components/detail-watched-button';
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
import { Badge } from '@/components/ui';

export const instant = false;

// Caching lives in the data functions (series-detail-data.ts) via
// 'use cache' + cacheLife('hours'): route-segment `revalidate` is not
// compatible with cacheComponents. User-specific parts (comments, verdict,
// watchlist, report) are client components and stay live.

interface SeriesDetailPageProps {
  params: Promise<{ slug: string }>;
}

/**
 * Full readable name for an ISO country/language code ('KR' ->
 * 'South Korea', 'ko' -> 'Korean') via Intl.DisplayNames; falls
 * back to the code itself when the runtime cannot name it, and to
 * an honest 'Unknown' when the catalogue has no value yet.
 */
function originName(code: string | null, type: 'region' | 'language'): string {
  if (!code) {
    return 'Unknown';
  }
  try {
    return (
      new Intl.DisplayNames(['en'], { type }).of(code.toUpperCase()) ?? code
    );
  } catch {
    return code;
  }
}

function yearRange(series: SeriesDetail): string {
  if (series.firstAirYear && series.lastAirYear) {
    return `${series.firstAirYear}\u2013${series.lastAirYear}`;
  }

  if (series.firstAirYear) {
    return `${series.firstAirYear}\u2013present`;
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
      siteName: 'EndWrap',
      title: `${title} | EndWrap`,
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
      title: `${title} | EndWrap`,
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
  // page transition revealed and hover preload warmed.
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
    publisher: {
      '@type': 'Organization',
      name: 'EndWrap',
      url: getSiteUrl(),
    },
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

  const facts: { label: string; value: ReactNode }[] = [
    { label: 'Years', value: yearRange(series) },
    {
      label: 'Seasons',
      value: `${series.seasonCount} complete`,
    },
    { label: 'Episodes', value: String(series.episodeCount) },
    {
      label: 'Networks',
      value: <DetailNetworks networks={series.networks} />,
    },
    // Country and language get their own labelled facts — never
    // mixed into one line, so each stays readable on its own.
    {
      label: 'Country',
      value: originName(series.originCountry, 'region'),
    },
    {
      label: 'Language',
      value: originName(series.originalLanguage, 'language'),
    },
  ];

  return (
    <div className="relative min-h-screen overflow-x-clip">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          // Escape '<' so a title containing '</script>' cannot
          // break out of the JSON-LD script tag.
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />
      {backdropUrl ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[1250px] overflow-hidden [mask-image:linear-gradient(to_bottom,black_30%,transparent_97%)]"
        >
          {/* Wash preset proxy URL — the same one the page transition
              revealed and hover preload warmed, so it is already
              in the browser cache when the detail opens. */}
          <DetailBannerImage src={backdropUrl} />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(14,17,16,0.2),rgba(14,17,16,0.62)_56%,#0e1110)]" />
        </div>
      ) : null}
      <SiteHeader />

      <main className="relative z-[2] mx-auto max-w-[1200px] px-4 pb-4 sm:px-6">
        <div className="detail-reveal mb-[18px] mt-6">
          <BackToHome variant="inline" label="Back to series" />
        </div>

        <div
          className="detail-reveal rounded-2xl border border-white/10 p-5 shadow-[0_34px_80px_-34px_rgba(0,0,0,0.78)] sm:p-7"
          style={{
            background:
              'linear-gradient(90deg, rgba(14,17,16,0.2), transparent 58%), linear-gradient(180deg, rgba(14,17,16,0.16), transparent 42%), rgba(22,27,26,0.88)',
            animationDelay: '60ms',
          }}
        >
          <div className="grid items-start gap-8 md:grid-cols-[212px_1fr]">
            <div className="relative mx-auto aspect-[2/3] w-full max-w-[212px] overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 shadow-[0_30px_54px_-22px_rgba(0,0,0,0.85)] md:mx-0">
              {posterUrl ? (
                <ImageWithFallback
                  src={posterUrl}
                  alt={`${series.title} poster`}
                  priority
                  sizes="(max-width: 768px) 212px, 212px"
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

            <div className="flex min-w-0 flex-col gap-4">
              <div className="flex min-h-[42px] items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="glossy-outline inline-flex h-[30px] items-center rounded-full px-3.5 text-[12.5px] font-extrabold uppercase tracking-[0.05em]">
                    {series.type === 'MINISERIES' ? 'Miniseries' : 'Series'}
                  </span>
                  <span
                    className={`inline-flex h-[30px] items-center rounded-full px-3.5 text-[12.5px] font-extrabold ${
                      series.status === 'CANCELED'
                        ? 'border border-orange-200/80 bg-gradient-to-br from-orange-200 via-orange-400 to-orange-500 text-zinc-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_10px_24px_-10px_rgba(251,146,60,0.7)]'
                        : 'glossy-fill'
                    }`}
                  >
                    {series.status === 'CANCELED' ? 'Canceled' : 'Ended'}
                  </span>
                  <DetailWatchlistTag tmdbId={series.tmdbId} />
                </div>
                <div className="flex flex-none gap-2.5">
                  <BookmarkButton tmdbId={series.tmdbId} variant="detail" />
                  <DetailWatchedButton tmdbId={series.tmdbId} />
                </div>
              </div>

              <div className="flex items-center justify-between gap-6">
                <div className="min-w-0">
                  <h1 className="break-words text-[clamp(34px,4.2vw,52px)] font-extrabold leading-[1.05] tracking-[-0.03em]">
                    {series.title}
                  </h1>
                  {hasOriginalTitle ? (
                    <p className="mt-1 text-sm text-zinc-400">
                      {series.originalTitle}
                    </p>
                  ) : null}
                </div>
                <div
                  className="flex-none text-right leading-[1.15]"
                  aria-label={
                    isValidScore(series.worthScore)
                      ? `Worth-watching score ${series.worthScore.toFixed(1)} out of 10`
                      : 'No rating data yet'
                  }
                >
                  <div
                    className="flex items-center justify-end gap-[7px] text-[22px] font-black tracking-tight sm:text-[27px]"
                    style={{
                      color: isValidScore(series.worthScore)
                        ? spectrumColor(series.worthScore)
                        : '#a1a1aa',
                    }}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                      className="h-[22px] w-[22px] fill-current"
                    >
                      <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" />
                    </svg>
                    <span>
                      {isValidScore(series.worthScore)
                        ? `${series.worthScore.toFixed(1)} / 10`
                        : '— / 10'}
                    </span>
                  </div>
                  <small className="mt-[5px] block text-[12.5px] font-semibold text-zinc-400">
                    {isValidScore(series.worthScore)
                      ? 'Worth-watching score'
                      : 'No rating data yet'}
                  </small>
                </div>
              </div>

              {series.genres.length > 0 ? (
                <div className="flex flex-wrap gap-2" aria-label="Genres">
                  {series.genres.map((genre) => (
                    <Badge size="md" key={genre.slug}>
                      {genre.name}
                    </Badge>
                  ))}
                </div>
              ) : null}

              <section aria-labelledby="synopsis-heading">
                <h2
                  id="synopsis-heading"
                  className="mb-2 text-[13px] font-extrabold uppercase tracking-[0.06em] text-zinc-400"
                >
                  Synopsis
                </h2>
                <p className="max-w-[74ch] whitespace-pre-wrap text-[15.5px] leading-[1.72] text-zinc-100/90">
                  {series.overview.trim() || 'No synopsis available.'}
                </p>
              </section>

              <DetailInsightsStrip
                tmdbId={series.tmdbId}
                endingVotes={series.endingVotes}
                qualityJourney={series.qualityJourney}
                hasEpisodeChart={(series.episodeRatings?.length ?? 0) > 0}
              />

              <dl className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
                {facts.map((fact) => (
                  <div
                    key={fact.label}
                    className="flex min-h-[78px] flex-col justify-center rounded-xl border border-zinc-800 bg-white/[0.04] px-[17px] py-3.5"
                  >
                    <dt className="mb-[5px] text-[12.5px] font-bold uppercase tracking-[0.045em] text-zinc-400">
                      {fact.label}
                    </dt>
                    <dd className="break-words text-[20px] font-bold leading-[1.2] tracking-[-0.015em]">
                      {fact.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <VerdictSection
            tmdbId={series.tmdbId}
            reportAction={
              <ReportNotFinishedButton
                tmdbId={series.tmdbId}
                title={series.title}
              />
            }
          />
        </div>

        {series.credits.length > 0 ? (
          <Reveal className="mt-11">
            <CreditRail credits={series.credits} />
          </Reveal>
        ) : null}

        {(series.episodeRatings?.length ?? 0) > 0 ? (
          <Reveal className="mt-11">
            <EpisodeRatingsChart
              ratings={series.episodeRatings}
              episodeCount={series.episodeCount}
            />
          </Reveal>
        ) : null}

        <Reveal className="mt-11">
          <div className="grid items-start gap-10 lg:grid-cols-12">
            {series.trailer ||
            (series.trailers && series.trailers.length > 0) ? (
              <section
                aria-labelledby="trailer-heading"
                className="lg:col-span-5"
              >
                <h2
                  id="trailer-heading"
                  className="text-[23px] font-extrabold tracking-tight"
                >
                  {series.trailers && series.trailers.length > 1
                    ? 'Trailers'
                    : 'Trailer'}
                </h2>
                <p className="mb-4 mt-1 text-sm text-zinc-400">
                  Official trailer
                  {series.trailers && series.trailers.length > 1 ? 's' : ''} on
                  YouTube.
                </p>
                <TrailerPlayer
                  title={series.title}
                  trailer={series.trailer}
                  trailers={series.trailers}
                />
              </section>
            ) : null}

            <section
              aria-labelledby="seasons-heading"
              className={
                series.trailer ||
                (series.trailers && series.trailers.length > 0)
                  ? 'lg:col-span-7'
                  : 'lg:col-span-12'
              }
            >
              <h2
                id="seasons-heading"
                className="text-[23px] font-extrabold tracking-tight"
              >
                Seasons
              </h2>
              <p className="mb-4 mt-1 text-sm text-zinc-400">
                Every season, complete — no cliffhanger left hanging.
              </p>
              <SeasonList seasons={series.seasons} />
            </section>
          </div>
        </Reveal>

        {similar.length > 0 ? (
          <Reveal className="mt-11">
            <Rail title="Similar series" series={similar} wide />
          </Reveal>
        ) : null}

        <Reveal>
          <CommentsSection tmdbId={series.tmdbId} initialData={comments} />
        </Reveal>
      </main>
    </div>
  );
}
