import { Suspense } from 'react';
import { BrowseClient } from '@/components/browse-client';

function BrowseFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <p className="text-zinc-400">Loading category…</p>
    </main>
  );
}

export const instant = false;

type SearchParams = Record<string, string | string[] | undefined>;

interface BrowsePageProps {
  searchParams: Promise<SearchParams>;
}

export default async function BrowsePage({ searchParams }: BrowsePageProps) {
  const params = await searchParams;
  const category =
    typeof params.category === 'string' ? params.category : undefined;

  return (
    <Suspense fallback={<BrowseFallback />}>
      <BrowseClient key={category ?? 'popular'} />
    </Suspense>
  );
}
