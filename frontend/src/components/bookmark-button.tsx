'use client';

import { useState } from 'react';
import type { MouseEvent } from 'react';
import { LoginModal } from '@/components/login-modal';
import { useCurrentUser } from '@/lib/use-current-user';
import { useWatchlistState } from '@/lib/watchlist-state';

interface BookmarkButtonProps {
  tmdbId: number;
  variant?: 'card' | 'detail';
}

function BookmarkIcon({
  filled,
  large = false,
}: {
  filled: boolean;
  large?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={large ? 'h-[19px] w-[19px]' : 'h-4 w-4'}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" />
    </svg>
  );
}

export function BookmarkButton({
  tmdbId,
  variant = 'card',
}: BookmarkButtonProps) {
  const { user, loading } = useCurrentUser();
  const { isSaved, toggle } = useWatchlistState(user?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [pop, setPop] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMounted, setModalMounted] = useState(false);
  const saved = user ? isSaved(tmdbId) : false;

  const position =
    variant === 'detail'
      ? 'relative inline-flex h-[42px] w-[42px] items-center justify-center rounded-full border backdrop-blur-[10px] transition duration-200 ease-out hover:-translate-y-0.5 hover:scale-105 active:scale-95'
      : 'absolute left-2 top-2 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-sm transition';

  const tone =
    variant === 'detail'
      ? saved
        ? 'border-transparent bg-emerald-500 text-emerald-950'
        : 'border-white/15 bg-zinc-950/40 text-zinc-100 hover:border-emerald-300'
      : saved
        ? 'border-emerald-300/70 bg-gradient-to-br from-emerald-400 to-emerald-600 text-emerald-950 shadow-[0_6px_18px_rgba(135,169,149,0.45)]'
        : 'border-white/20 bg-black/60 text-white hover:bg-black/75';

  async function handleClick(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();

    if (loading || busy) {
      return;
    }

    if (!user) {
      setModalMounted(true);
      setModalOpen(true);
      return;
    }

    setBusy(true);

    try {
      await toggle(tmdbId);
      setPop(true);
      window.setTimeout(() => setPop(false), 560);
    } catch {
      // The shared store keeps the previous state; nothing else to do here.
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        aria-pressed={saved}
        aria-label={saved ? 'Remove from watchlist' : 'Add to watchlist'}
        title={saved ? 'Remove from watchlist' : 'Add to watchlist'}
        className={`${position} ${tone} disabled:cursor-wait`}
      >
        {pop ? (
          <span
            aria-hidden="true"
            className="icon-ring-pulse pointer-events-none absolute inset-0 rounded-full border-2 border-emerald-300/80"
          />
        ) : null}
        <span
          className={
            pop ? 'bookmark-pop relative inline-flex' : 'relative inline-flex'
          }
        >
          <BookmarkIcon filled={saved} large={variant === 'detail'} />
        </span>
      </button>

      {modalMounted ? (
        <LoginModal open={modalOpen} onClose={() => setModalOpen(false)} />
      ) : null}
    </>
  );
}
