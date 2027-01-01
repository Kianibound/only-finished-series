import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HomeClient } from '@/components/home-client';

const homeDescription =
  'Every show on EndWrap has ended. Browse ended series by genre, network, year, and rating — no waiting for a next season, no cliffhanger cancellations.';

export const metadata: Metadata = {
  title: { absolute: 'Only finished series | EndWrap' },
  description: homeDescription,
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    siteName: 'EndWrap',
    title: 'Only finished series | EndWrap',
    description: homeDescription,
    url: '/',
    images: [
      {
        url: '/hero.jpg',
        width: 2400,
        height: 800,
        alt: 'Backdrops from finished series',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Only finished series | EndWrap',
    description: homeDescription,
    images: ['/hero.jpg'],
  },
};

function HomeFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <p className="text-zinc-400">Loading series…</p>
    </main>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<HomeFallback />}>
      <HomeClient />
    </Suspense>
  );
}
