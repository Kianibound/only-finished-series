'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api-client';
import { useCurrentUser } from '@/lib/use-current-user';
import {
  addToWatchlist,
  fetchWatchlist,
  removeFromWatchlist,
} from '@/lib/watchlist-api';

interface WatchlistButtonProps {
  tmdbId: number;
}

export function WatchlistButton({ tmdbId }: WatchlistButtonProps) {
  const { user, loading } = useCurrentUser();
  const [saved, setSaved] = useState(false);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;

    async function checkSaved() {
      setChecking(true);

      try {
        const result = await fetchWatchlist();

        if (!cancelled) {
          setSaved(result.items.some((item) => item.tmdbId === tmdbId));
        }
      } catch {
        if (!cancelled) {
          setSaved(false);
        }
      } finally {
        if (!cancelled) {
          setChecking(false);
        }
      }
    }

    void checkSaved();

    return () => {
      cancelled = true;
    };
  }, [user, tmdbId]);

  async function handleToggle() {
    setBusy(true);
    setError(null);

    try {
      if (saved) {
        await removeFromWatchlist(tmdbId);
        setSaved(false);
      } else {
        await addToWatchlist(tmdbId);
        setSaved(true);
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setSaved(true);
      } else if (error instanceof ApiError && error.status === 404) {
        setSaved(false);
      } else {
        setError('Could not update the watchlist. Please try again.');
      }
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
        disabled={busy || checking}
        aria-pressed={saved}
        className={
          saved
            ? 'rounded-lg border border-emerald-500 bg-emerald-950/60 px-4 py-2 text-sm font-medium text-emerald-300 transition hover:bg-emerald-900/60 disabled:opacity-60'
            : 'rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:opacity-60'
        }
      >
        {busy
          ? 'Saving…'
          : checking
            ? 'Checking…'
            : saved
              ? 'Saved ✓'
              : 'Add to watchlist'}
      </button>
      {error ? (
        <p className="text-xs text-red-300" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
