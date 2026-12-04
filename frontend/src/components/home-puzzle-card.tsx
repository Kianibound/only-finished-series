'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PuzzleGame } from '@/components/puzzle-game';
import { PENDING_SHARE_KEY } from '@/lib/puzzle-share';
import {
  fetchCurrentPuzzle,
  type CurrentPuzzleResponse,
} from '@/lib/puzzle-api';
import { getGuestToken } from '@/lib/guest-token';
import { useCurrentUser } from '@/lib/use-current-user';

interface HomePuzzleCardProps {
  className?: string;
}

export function HomePuzzleCard({ className = '' }: HomePuzzleCardProps) {
  const { user, loading: authLoading } = useCurrentUser();
  const [guestToken] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : getGuestToken(),
  );
  const [data, setData] = useState<CurrentPuzzleResponse | null>(null);
  const [open, setOpen] = useState(false);
  const [openCelebration, setOpenCelebration] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (authLoading || (!user && guestToken === null)) {
      return;
    }

    let cancelled = false;

    fetchCurrentPuzzle(user ? null : guestToken)
      .then((result) => {
        if (cancelled) {
          return;
        }

        setData(result);

        if (user) {
          try {
            if (window.sessionStorage.getItem(PENDING_SHARE_KEY)) {
              setOpen(true);
            }
          } catch {
            // Ignore storage failures.
          }
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [authLoading, guestToken, refreshKey, user]);

  function openPuzzle(celebrate = false) {
    setOpenCelebration(celebrate);
    setOpen(true);
  }

  function closeModal() {
    setOpen(false);
    setOpenCelebration(false);
    setRefreshKey((current) => current + 1);
  }

  const attempt = data?.attempt;
  const finished = attempt?.finished === true;
  const solved = attempt?.solved === true;

  return (
    <>
      <section
        className={`flex flex-wrap items-center gap-4 rounded-2xl border border-amber-900/50 bg-gradient-to-r from-amber-950/50 via-amber-950/12 to-zinc-900 p-5 ${className}`}
        aria-label="Weekly puzzle"
      >
        <button
          type="button"
          onClick={() => openPuzzle()}
          className="flex min-w-0 flex-1 items-center gap-4 text-left"
        >
          <span
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-amber-500 font-extrabold text-2xl text-zinc-950"
          >
            ?
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-bold text-zinc-100">
              {finished
                ? `Puzzle #${data?.puzzle.number ?? ''} — ${
                    solved ? 'solved' : 'complete'
                  }`
                : 'Puzzle of the week'}
            </span>
            <span className="mt-0.5 block text-sm text-amber-100/70">
              {finished
                ? solved
                  ? `You earned +${attempt?.points ?? 0} points this week. Share your result or play next Friday’s puzzle.`
                  : 'You played this week’s puzzle. A new one lands every Friday.'
                : 'One guide, four hints, one finished series. Play free — no account needed.'}
            </span>
          </span>
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {finished ? (
            <Link
              href="/puzzles"
              className="rounded-lg border border-amber-700/60 px-4 py-2 text-sm font-medium text-amber-200 transition hover:border-amber-500 hover:text-amber-100"
            >
              Puzzle page
            </Link>
          ) : null}
          {solved ? (
            <button
              type="button"
              onClick={() => openPuzzle(true)}
              className="rounded-lg border border-emerald-700/60 px-4 py-2 text-sm font-medium text-emerald-300 transition hover:border-emerald-500 hover:text-emerald-200"
            >
              Share result
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => openPuzzle()}
            className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            {finished ? 'View result' : 'Play the puzzle'}
          </button>
        </div>
      </section>

      {open ? (
        <div
          className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/75 px-4 py-8 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Weekly puzzle"
          onClick={closeModal}
        >
          <div
            className="relative my-auto w-full max-w-3xl"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={closeModal}
              aria-label="Close puzzle"
              className="absolute right-0 top-0 z-10 -translate-y-10 rounded-lg border border-zinc-700 bg-zinc-950/80 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-white"
            >
              Close
            </button>
            <PuzzleGame
              openCelebration={openCelebration}
              onSolved={() => setRefreshKey((current) => current + 1)}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
