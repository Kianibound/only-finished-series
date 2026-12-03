'use client';

import { useState } from 'react';
import type { MouseEvent } from 'react';
import { LoginModal } from '@/components/login-modal';
import { useCurrentUser } from '@/lib/use-current-user';
import { useWatchedState } from '@/lib/watched-state';

type WatchedVariant = 'card' | 'detail' | 'chip' | 'compact';

interface WatchedButtonProps {
  tmdbId: number;
  variant?: WatchedVariant;
}

function CheckCircleIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {filled ? (
        <>
          <circle cx="12" cy="12" r="9" fill="currentColor" stroke="none" />
          <path d="m8.5 12.5 2.5 2.5 4.5-5" stroke="#fff" />
        </>
      ) : (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m8.5 12.5 2.5 2.5 4.5-5" />
        </>
      )}
    </svg>
  );
}

function BigCheck() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-9 w-9"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m5 12.5 4.5 4.5L19 7" />
    </svg>
  );
}

export function WatchedButton({
  tmdbId,
  variant = 'card',
}: WatchedButtonProps) {
  const { user, loading } = useCurrentUser();
  const { isWatched, toggle } = useWatchedState(user?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [pop, setPop] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMounted, setModalMounted] = useState(false);
  const watched = user ? isWatched(tmdbId) : false;

  const position =
    variant === 'card'
      ? 'absolute bottom-2 right-2 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-sm transition'
      : variant === 'detail'
        ? 'inline-flex h-10 items-center justify-center gap-2 rounded-lg border px-4 text-sm font-medium transition'
        : variant === 'chip'
          ? 'inline-flex items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition'
          : 'inline-flex h-7 w-7 items-center justify-center rounded-full border transition';

  const tone =
    variant === 'card' || variant === 'compact'
      ? watched
        ? 'border-emerald-400/60 bg-emerald-600 text-white'
        : 'border-white/20 bg-black/60 text-white hover:bg-black/75'
      : watched
        ? 'border-emerald-500 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/60'
        : 'border-zinc-700 text-zinc-300 hover:border-emerald-500 hover:text-white';

  const label = watched ? 'Remove from watched' : 'Mark as watched';
  const showsText = variant === 'detail' || variant === 'chip';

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
      const next = await toggle(tmdbId);

      if (next) {
        setPop(true);
        window.setTimeout(() => setPop(false), 400);

        if (variant === 'card') {
          setCelebrate(true);
          window.setTimeout(() => setCelebrate(false), 520);
        }
      }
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
        aria-pressed={watched}
        aria-label={label}
        title={label}
        className={`${position} ${tone} disabled:cursor-wait`}
      >
        <span
          className={
            pop && variant !== 'card'
              ? 'watched-icon-pop inline-flex'
              : 'inline-flex'
          }
        >
          <CheckCircleIcon filled={watched} />
        </span>
        {showsText ? <span>Watched</span> : null}
      </button>

      {celebrate && variant === 'card' ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center motion-reduce:hidden"
        >
          <span className="watched-pop inline-flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-950/60 ring-4 ring-emerald-400/30">
            <BigCheck />
          </span>
        </span>
      ) : null}

      {modalMounted ? (
        <LoginModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          title="Log in to mark as watched"
          description="Watched marks are saved to your account. Log in or create an account to keep them."
        />
      ) : null}
    </>
  );
}
