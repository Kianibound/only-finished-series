'use client';

import { SiteHeader } from '@/components/site-header';
import { SuggestForm } from '@/components/suggest/suggest-form';

export function SuggestClient() {
  return (
    <div className="min-h-screen bg-zinc-950">
      <SiteHeader />

      <main className="mx-auto w-full max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-extrabold tracking-tight text-zinc-100 sm:text-3xl">
          Finished series not in our list? Tell us so we can add it.
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          No account needed. Four short fields — we verify the series and add it
          after review.
        </p>

        <SuggestForm />
      </main>
    </div>
  );
}
