import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SearchResultsClient } from '@/components/search-results-client';

export const metadata: Metadata = {
  title: 'Search results | Finished Series',
  description: 'Search finished series by title.',
};

function SearchFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <p className="text-zinc-400">Loading search results…</p>
    </main>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<SearchFallback />}>
      <SearchResultsClient />
    </Suspense>
  );
}
