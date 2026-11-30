import { Suspense } from 'react';
import { OAuthCallback } from '@/components/oauth-callback';

function CallbackFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 text-center text-sm text-zinc-400 shadow-xl">
        Loading…
      </section>
    </main>
  );
}

export default function GoogleCallbackPage() {
  return (
    <Suspense fallback={<CallbackFallback />}>
      <OAuthCallback provider="google" />
    </Suspense>
  );
}
