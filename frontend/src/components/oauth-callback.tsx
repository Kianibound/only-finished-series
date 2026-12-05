'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { completeOAuth, takeOAuthNext } from '@/lib/oauth-api';
import type { OAuthProviderName } from '@/lib/oauth-api';
import { invalidateAuthCache } from '@/lib/use-current-user';

const PROVIDER_LABEL: Record<OAuthProviderName, string> = {
  google: 'Google',
  github: 'GitHub',
};

interface OAuthCallbackProps {
  provider: OAuthProviderName;
}

export function OAuthCallback({ provider }: OAuthCallbackProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const startedRef = useRef(false);

  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const providerError = searchParams.get('error');
  const initialError =
    providerError || !code || !state
      ? `${PROVIDER_LABEL[provider]} sign-in was cancelled or incomplete.`
      : null;

  useEffect(() => {
    if (!code || !state || initialError || startedRef.current) {
      return;
    }

    startedRef.current = true;

    completeOAuth(provider, code, state)
      .then(() => {
        invalidateAuthCache();
        router.replace(takeOAuthNext());
        router.refresh();
      })
      .catch(() => {
        setError(
          `Could not sign in with ${PROVIDER_LABEL[provider]}. Please try again.`,
        );
      });
  }, [code, initialError, provider, router, state]);

  const displayError = error ?? initialError;

  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 text-center shadow-xl">
        <h1 className="text-xl font-bold">Signing you in…</h1>

        {displayError ? (
          <>
            <p
              className="mt-4 rounded-lg bg-red-950/50 px-3 py-2 text-sm text-red-300"
              role="alert"
            >
              {displayError}
            </p>
            <Link
              href="/auth/login"
              className="mt-5 inline-block rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-200 transition hover:border-emerald-500"
            >
              Back to log in
            </Link>
          </>
        ) : (
          <p className="mt-2 text-sm text-zinc-400">
            Completing sign-in with {PROVIDER_LABEL[provider]}…
          </p>
        )}
      </section>
    </main>
  );
}
