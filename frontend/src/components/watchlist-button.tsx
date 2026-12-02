'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useCurrentUser } from '@/lib/use-current-user';
import { useWatchlistState } from '@/lib/watchlist-state';

interface WatchlistButtonProps {
  tmdbId: number;
}

export function WatchlistButton({ tmdbId }: WatchlistButtonProps) {
  const { user, loading } = useCurrentUser();
  const { isSaved, toggle } = useWatchlistState(user?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saved = user ? isSaved(tmdbId) : false;

  async function handleToggle() {
    setBusy(true);
    setError(null);

    try {
      await toggle(tmdbId);
    } catch {
      setError('Could not update the watchlist. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <span className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-500">
        Checking watchlist…
      </span>
    );
  }

  if (!user) {
    return (
      <Link
        href="/auth/login"
        className="inline-flex rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:border-emerald-500 hover:text-white"
      >
        Log in to save
      </Link>
    );
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleToggle}
        disabled={busy}
        aria-pressed={saved}
        className={
          saved
            ? 'rounded-lg border border-emerald-500 bg-emerald-950/60 px-4 py-2 text-sm font-medium text-emerald-300 transition hover:bg-emerald-900/60 disabled:opacity-60'
            : 'rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:opacity-60'
        }
      >
        {busy ? 'Saving…' : saved ? 'Saved ✓' : 'Add to watchlist'}
      </button>
      {error ? (
        <p className="text-xs text-red-300" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
