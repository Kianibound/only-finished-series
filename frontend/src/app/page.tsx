import { Suspense } from 'react';
import { HomeClient } from '@/components/home-client';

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
