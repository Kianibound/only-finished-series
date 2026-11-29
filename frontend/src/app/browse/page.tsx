import { Suspense } from 'react';
import { BrowseClient } from '@/components/browse-client';

function BrowseFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <p className="text-zinc-400">Loading category…</p>
    </main>
  );
}

export default function BrowsePage() {
  return (
    <Suspense fallback={<BrowseFallback />}>
      <BrowseClient />
    </Suspense>
  );
}
