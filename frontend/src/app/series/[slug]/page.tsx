import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CommentsSection } from '@/components/comments-section';
import { CreditRail } from '@/components/credit-rail';
import { Rail } from '@/components/rail';
import { RandomSeriesButton } from '@/components/random-series-button';
import { SeasonList } from '@/components/season-list';
import { TmdbAttribution } from '@/components/tmdb-attribution';
import { WatchlistButton } from '@/components/watchlist-button';
import {
  fetchInitialComments,
  fetchSeriesDetail,
  fetchSimilarSeries,
  type SeriesDetail,
} from '@/lib/series-detail-data';
import { parseSeriesTmdbId } from '@/lib/series-slug';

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

  const posterUrl = series.posterPath
    ? `${DETAIL_POSTER_BASE}${series.posterPath}`
    : null;
  const hasOriginalTitle =
    series.originalTitle.trim() !== '' &&
    series.originalTitle.trim() !== series.title.trim();

  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-800">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
          <Link href="/" className="text-lg font-bold tracking-tight">
            Finished Series
          </Link>
          <nav className="flex items-center gap-3 text-sm">
            <RandomSeriesButton label="Random series" />
            <Link
              href="/"
              className="text-zinc-400 transition hover:text-zinc-200"
            >
              All series
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8">
        <Link
          href="/"
          className="text-sm text-zinc-400 transition hover:text-zinc-200"
        >
          Back to all series
        </Link>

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
                <p className="text-sm font-medium tracking-wide text-emerald-400">
                  {series.type === 'MINISERIES' ? 'Miniseries' : 'Series'}
                </p>
                <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
                  {series.title}
                </h1>
                {hasOriginalTitle ? (
                  <p className="mt-1 text-sm text-zinc-500">
                    {series.originalTitle}
                  </p>
                ) : null}
              </div>

              <WatchlistButton tmdbId={series.tmdbId} />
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
