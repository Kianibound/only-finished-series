import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { BackToHome } from '@/components/back-to-home';
import { BookmarkButton } from '@/components/bookmark-button';
import { CommentsSection } from '@/components/comments-section';
import { CreditRail } from '@/components/credit-rail';
import { Rail } from '@/components/rail';
import { SeasonList } from '@/components/season-list';
import { SiteHeader } from '@/components/site-header';
import { TmdbAttribution } from '@/components/tmdb-attribution';
import { VerdictSection } from '@/components/verdict-section';
import { WatchedButton } from '@/components/watched-button';
import { WatchlistButton } from '@/components/watchlist-button';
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
import { getSiteUrl } from '@/lib/site-url';

export const instant = false;

const DETAIL_POSTER_BASE = 'https://image.tmdb.org/t/p/w780';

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
  const image = series.posterPath
    ? `${DETAIL_POSTER_BASE}${series.posterPath}`
    : '/hero.jpg';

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

  const posterUrl = series.posterPath
    ? `${DETAIL_POSTER_BASE}${series.posterPath}`
    : null;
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

      <main className="mx-auto max-w-6xl px-4 py-8">
        <BackToHome variant="inline" label="Back to series" />

        <div className="mt-6 grid gap-8 md:grid-cols-[320px_1fr]">
          <div className="mx-auto w-full max-w-[320px]">
            <div className="relative aspect-[2/3] overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900">
              {posterUrl ? (
                <Image
                  src={posterUrl}
                  alt={`${series.title} poster`}
                  fill
                  priority
                  sizes="(max-width: 768px) 80vw, 320px"
                  className="object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center px-4 text-center text-sm text-zinc-500">
                  No poster available
                </div>
              )}
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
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
                <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
                  {series.title}
                </h1>
                {hasOriginalTitle ? (
                  <p className="mt-1 text-sm text-zinc-500">
                    {series.originalTitle}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                <WatchlistButton tmdbId={series.tmdbId} />
                <BookmarkButton tmdbId={series.tmdbId} variant="detail" />
                <WatchedButton tmdbId={series.tmdbId} variant="detail" />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-zinc-400">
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
            </div>

            {series.genres.length > 0 || series.networks.length > 0 ? (
              <div className="mt-5 flex flex-wrap gap-2">
                {series.genres.map((genre) => (
                  <span
                    key={genre.slug}
                    className="rounded-full border border-zinc-700 px-3 py-1 text-xs text-zinc-300"
                  >
                    {genre.name}
                  </span>
                ))}
                {series.networks.map((network) => (
                  <span
                    key={network.slug}
                    className="rounded-full border border-emerald-900 bg-emerald-950/40 px-3 py-1 text-xs text-emerald-300"
                  >
                    {network.name}
                  </span>
                ))}
              </div>
            ) : null}

            <section className="mt-8">
              <h2 className="text-lg font-semibold">Synopsis</h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-zinc-300">
                {series.overview.trim() || 'No synopsis available.'}
              </p>
            </section>

            <VerdictSection tmdbId={series.tmdbId} />

            {series.trailer ? (
              <section className="mt-8" aria-labelledby="trailer-heading">
                <h2 id="trailer-heading" className="text-lg font-semibold">
                  Trailer
                </h2>
                <a
                  href={`https://www.youtube.com/watch?v=${series.trailer.key}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative mt-3 block aspect-video w-full max-w-md overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900"
                >
                  <Image
                    src={`https://i.ytimg.com/vi/${series.trailer.key}/hqdefault.jpg`}
                    alt={`${series.title} trailer thumbnail`}
                    fill
                    sizes="(max-width: 768px) 100vw, 448px"
                    className="object-cover transition group-hover:opacity-80"
                  />
                  <span className="absolute inset-0 bg-black/30 transition group-hover:bg-black/20" />
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/70 text-white ring-2 ring-white/70 transition group-hover:bg-emerald-600/90">
                      <svg
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                        className="ml-1 h-6 w-6 fill-current"
                      >
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    </span>
                  </span>
                  <span className="absolute bottom-2 left-2 rounded bg-black/70 px-2 py-1 text-xs text-zinc-100">
                    Watch on YouTube
                  </span>
                </a>
              </section>
            ) : null}
          </div>
        </div>

        <CreditRail credits={series.credits} />

        <section className="mt-12" aria-labelledby="seasons-heading">
          <h2 id="seasons-heading" className="text-2xl font-bold">
            Seasons
          </h2>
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
