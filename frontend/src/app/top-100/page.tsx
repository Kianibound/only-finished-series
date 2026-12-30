import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { BackToHome } from '@/components/back-to-home';
import { SiteHeader } from '@/components/site-header';
import { TmdbAttribution } from '@/components/tmdb-attribution';
import { Top100List } from '@/components/top-100-list';
import { MutedText, Skeleton } from '@/components/ui';
import { fetchTop100 } from '@/lib/top-100-data';

const top100Description =
  'The highest-rated finished series and mini-series, ranked by a worth-watching score based on IMDb and TMDB ratings plus site scores. Every show here has ended — no waiting for a next season.';

export const metadata: Metadata = {
  title: 'Top 100 finished series',
  description: top100Description,
  alternates: {
    canonical: '/top-100',
  },
  openGraph: {
    type: 'website',
    title: 'Top 100 finished series | Finished Series',
    description: top100Description,
    url: '/top-100',
  },
  twitter: {
    card: 'summary',
    title: 'Top 100 finished series | Finished Series',
    description: top100Description,
  },
};

type Top100Tab = 'series' | 'miniseries';

const TABS: Array<{ id: Top100Tab; label: string; href: string }> = [
  { id: 'series', label: 'Top 100 Series', href: '/top-100' },
  {
    id: 'miniseries',
    label: 'Top 100 Mini-Series',
    href: '/top-100?tab=miniseries',
  },
];

function Top100Fallback() {
  return (
    <div aria-hidden="true" className="mt-6 space-y-2">
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-11 w-36 rounded-full bg-white/[0.06]" />
        <Skeleton className="h-11 w-48 rounded-full bg-white/[0.06]" />
      </div>
      <div className="grid grid-cols-1 gap-4 pt-3 lg:grid-cols-2">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton
            key={index}
            className="h-[225px] w-full rounded-xl bg-white/[0.06] sm:h-[324px]"
          />
        ))}
      </div>
    </div>
  );
}

async function Top100Content({ tab }: { tab: Top100Tab }) {
  const data = await fetchTop100();

  if (data === null) {
    return (
      <div className="mt-5 rounded-xl border border-white/[0.07] bg-white/[0.035] px-4 py-8 text-center">
        <p className="font-semibold text-zinc-100">
          The ranking could not be loaded.
        </p>
        <MutedText className="mt-2">
          Nothing is lost — please try again in a moment.
        </MutedText>
        <Link
          href={tab === 'miniseries' ? '/top-100?tab=miniseries' : '/top-100'}
          className="mt-4 inline-flex h-11 items-center rounded-full border border-emerald-300 px-5 text-sm font-bold text-emerald-300 transition hover:bg-emerald-300/[0.07] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          Try again
        </Link>
      </div>
    );
  }

  const items = tab === 'miniseries' ? data.miniseries : data.series;
  const noun = tab === 'miniseries' ? 'mini-series' : 'series';

  if (items.length === 0) {
    return (
      <div className="mt-5 rounded-xl border border-white/[0.07] bg-white/[0.035] px-4 py-8 text-center">
        <p className="font-semibold text-zinc-100">
          No {noun} qualify for the ranking yet.
        </p>
        <MutedText className="mt-2">
          A {tab === 'miniseries' ? 'mini-series' : 'series'} needs a
          worth-watching score backed by at least{' '}
          {data.minTmdbVotes.toLocaleString('en-US')} TMDB votes or{' '}
          {data.minImdbVotes.toLocaleString('en-US')} IMDb votes to appear here.
        </MutedText>
      </div>
    );
  }

  return (
    <>
      <MutedText size="sm" className="mt-4">
        Showing {items.length} of {data.limit} — ranked by worth-watching score
        (IMDb + TMDB, site scores blended in). Only {noun} with at least{' '}
        {data.minTmdbVotes.toLocaleString('en-US')} TMDB votes or{' '}
        {data.minImdbVotes.toLocaleString('en-US')} IMDb votes qualify, so a
        little-known title cannot rank on a handful of ratings.
      </MutedText>
      <Top100List items={items} />
    </>
  );
}

type SearchParams = Record<string, string | string[] | undefined>;

interface Top100PageProps {
  searchParams: Promise<SearchParams>;
}

/**
 * Tabs + list read searchParams, so they live inside <Suspense>: the
 * static shell (header, title) prerenders and streams immediately,
 * the ranking follows from the cached fetch. Tab state is the URL
 * (?tab=miniseries), so tabs are shareable and switching never
 * refetches — both lists arrive in one cached response.
 */
async function Top100TabsAndList({ searchParams }: Top100PageProps) {
  const params = await searchParams;
  const tab: Top100Tab = params.tab === 'miniseries' ? 'miniseries' : 'series';

  return (
    <>
      <nav
        aria-label="Top 100 categories"
        className="mt-6 flex flex-wrap gap-2"
      >
        {TABS.map((item) => {
          const active = item.id === tab;

          return (
            <Link
              key={item.id}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex h-11 items-center rounded-full border px-4 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                active
                  ? 'border-emerald-300 bg-emerald-300/[0.08] text-emerald-200'
                  : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:border-emerald-300/60 hover:text-white'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <Top100Content tab={tab} />
    </>
  );
}

export default function Top100Page({ searchParams }: Top100PageProps) {
  return (
    <div className="min-h-screen">
      <SiteHeader />

      <main className="mx-auto max-w-7xl px-4 py-8">
        <BackToHome variant="inline" label="Back to home" />

        <section className="mt-6">
          <p className="mb-2 text-sm font-medium tracking-wide text-emerald-400">
            Ranking
          </p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Top 100
          </h1>
          <MutedText className="mt-3 max-w-2xl">
            The best finished shows to watch next — every title here has ended,
            so the whole story is ready when you are.
          </MutedText>
        </section>

        <Suspense fallback={<Top100Fallback />}>
          <Top100TabsAndList searchParams={searchParams} />
        </Suspense>
      </main>

      <TmdbAttribution />
    </div>
  );
}
