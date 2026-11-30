'use client';

import { useState } from 'react';
import { ApiError } from '@/lib/api-client';
import {
  rememberOAuthNext,
  startOAuth,
  type OAuthProviderName,
} from '@/lib/oauth-api';

interface OAuthButtonsProps {
  next?: string | null;
}

export function OAuthButtons({ next }: OAuthButtonsProps) {
  const [pending, setPending] = useState<OAuthProviderName | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleStart(provider: OAuthProviderName) {
    setPending(provider);
    setError(null);
    rememberOAuthNext(next ?? null);

    try {
      await startOAuth(provider);
    } catch (error) {
      if (error instanceof ApiError && error.status === 503) {
        setError('This sign-in method is not configured yet.');
      } else {
        setError('Could not start sign in. Please try again.');
      }

      setPending(null);
    }
  }

  return (
    <div className="mt-6">
      <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-zinc-500">
        <span className="h-px flex-1 bg-zinc-800" />
        or
        <span className="h-px flex-1 bg-zinc-800" />
      </div>

      <div className="mt-4 space-y-3">
        <button
          type="button"
          onClick={() => handleStart('google')}
          disabled={pending !== null}
          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-3 text-sm font-medium text-zinc-100 transition hover:border-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending === 'google' ? 'Redirecting…' : 'Continue with Google'}
        </button>
        <button
          type="button"
          onClick={() => handleStart('github')}
          disabled={pending !== null}
          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-3 text-sm font-medium text-zinc-100 transition hover:border-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending === 'github' ? 'Redirecting…' : 'Continue with GitHub'}
        </button>
      </div>

      {error ? (
        <p
          className="mt-3 rounded-lg bg-red-950/50 px-3 py-2 text-sm text-red-300"
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
