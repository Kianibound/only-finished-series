'use client';

import { useEffect, useId, useState } from 'react';
import type { MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { LoginModal } from '@/components/login-modal';
import { useCurrentUser } from '@/lib/use-current-user';
import { useWatchedState } from '@/lib/watched-state';

type WatchedVariant = 'card' | 'detail' | 'chip' | 'compact';

interface WatchedButtonProps {
  tmdbId: number;
  variant?: WatchedVariant;
  fullWidth?: boolean;
  showFlag?: boolean;
  onWatched?: () => void;
}

function stop(event: MouseEvent<HTMLButtonElement>): void {
  event.preventDefault();
  event.stopPropagation();
}

function EyeIcon({ active }: { active: boolean }) {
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
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" fill={active ? 'currentColor' : 'none'} />
    </svg>
  );
}

function BigCheck() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-11 w-11 sm:h-12 sm:w-12"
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
  fullWidth = false,
  showFlag = true,
  onWatched,
}: WatchedButtonProps) {
  const { user, loading } = useCurrentUser();
  const { isWatched, isFresh, toggle, setFresh } = useWatchedState(
    user?.id ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [pop, setPop] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMounted, setModalMounted] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const confirmTitleId = useId();
  const watched = user ? isWatched(tmdbId) : false;
  const fresh = user ? isFresh(tmdbId) : null;

  useEffect(() => {
    if (!confirmRemoveOpen) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setConfirmRemoveOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);

    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [confirmRemoveOpen]);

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
  const isFreshWatched = fresh === true;

  async function performToggle(): Promise<void> {
    setBusy(true);

    try {
      const next = await toggle(tmdbId);

      if (next) {
        setPop(true);
        window.setTimeout(() => setPop(false), 600);

        if (variant === 'card') {
          setCelebrate(true);
          window.setTimeout(() => setCelebrate(false), 720);
        }

        if (variant !== 'compact') {
          setPromptOpen(true);
        }

        onWatched?.();
      } else {
        setPromptOpen(false);
      }
    } catch {
      // The shared store keeps the previous state; nothing else to do here.
    } finally {
      setBusy(false);
    }
  }

  async function handleClick(event: MouseEvent<HTMLButtonElement>) {
    stop(event);

    if (loading || busy) {
      return;
    }

    if (!user) {
      setModalMounted(true);
      setModalOpen(true);
      return;
    }

    if (watched) {
      setConfirmRemoveOpen(true);
      return;
    }

    await performToggle();
  }

  async function chooseFresh(
    event: MouseEvent<HTMLButtonElement>,
    value: boolean,
  ) {
    stop(event);

    if (busy) {
      return;
    }

    if (value) {
      setPromptOpen(false);
      return;
    }

    setBusy(true);

    try {
      await setFresh(tmdbId, false);
      setPromptOpen(false);
    } catch {
      // Keep the prompt open so the user can retry or dismiss.
    } finally {
      setBusy(false);
    }
  }

  function dismissPrompt(event: MouseEvent<HTMLButtonElement>) {
    stop(event);
    setPromptOpen(false);
  }

  async function flipFresh(event: MouseEvent<HTMLButtonElement>) {
    stop(event);

    if (busy) {
      return;
    }

    setBusy(true);

    try {
      await setFresh(tmdbId, !isFreshWatched);
    } catch {
      // Keep the current flag.
    } finally {
      setBusy(false);
    }
  }

  const button = (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy}
      aria-pressed={watched}
      aria-label={label}
      title={label}
      className={`${position} ${tone} ${fullWidth ? 'w-full' : ''} disabled:cursor-wait`}
    >
      <span
        className={
          pop && variant !== 'card'
            ? 'watched-icon-pop inline-flex'
            : 'inline-flex'
        }
      >
        <EyeIcon active={watched} />
      </span>
      {showsText ? <span>Watched</span> : null}
    </button>
  );

  const popover = (
    <div
      role="group"
      aria-label="When did you watch it?"
      className="absolute left-0 top-full z-30 mt-2 w-56 rounded-lg border border-zinc-700 bg-zinc-950/95 p-2.5 shadow-xl backdrop-blur-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-zinc-300">
          When did you watch it?
        </p>
        <button
          type="button"
          onClick={dismissPrompt}
          aria-label="Dismiss"
          className="inline-flex h-5 w-5 items-center justify-center rounded text-zinc-500 transition hover:bg-zinc-800 hover:text-white"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="h-3 w-3"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <div className="mt-2 flex gap-1.5">
        <button
          type="button"
          onClick={(event) => chooseFresh(event, true)}
          className="flex-1 rounded bg-emerald-600 px-2 py-1.5 text-[11px] font-medium text-white transition hover:bg-emerald-500"
        >
          Just watched
        </button>
        <button
          type="button"
          onClick={(event) => chooseFresh(event, false)}
          className="flex-1 rounded border border-zinc-600 px-2 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-amber-500 hover:text-amber-300"
        >
          Watched before
        </button>
      </div>
    </div>
  );

  const flagChip = watched ? (
    <button
      type="button"
      onClick={flipFresh}
      disabled={busy}
      title="Change when you watched it"
      aria-label={`Watched flag: ${isFreshWatched ? 'just watched' : 'watched before'}. Change it.`}
      className={`inline-flex items-center justify-center rounded-full border px-2 py-1 text-[11px] font-medium transition disabled:cursor-wait ${
        isFreshWatched
          ? 'border-emerald-700/60 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/60'
          : 'border-amber-700/60 bg-amber-950/40 text-amber-300 hover:bg-amber-900/40'
      }`}
    >
      {isFreshWatched ? 'Just watched' : 'Watched before'}
    </button>
  ) : null;

  return (
    <>
      {variant === 'detail' || variant === 'chip' ? (
        <>
          <div className={`relative inline-flex ${fullWidth ? 'flex-1' : ''}`}>
            {button}
            {promptOpen ? popover : null}
          </div>
          {showFlag ? flagChip : null}
        </>
      ) : (
        button
      )}

      {celebrate && variant === 'card' ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center motion-reduce:hidden"
        >
          <span className="watched-pop inline-flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500 text-white shadow-2xl shadow-emerald-950/70 ring-4 ring-emerald-400/40 sm:h-24 sm:w-24">
            <BigCheck />
          </span>
        </span>
      ) : null}

      {promptOpen && variant === 'card' ? (
        <div
          role="group"
          aria-label="When did you watch it?"
          className="absolute inset-x-0 bottom-0 z-30 border-t border-white/10 bg-black/85 p-2 backdrop-blur-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-zinc-200">
              When did you watch it?
            </p>
            <button
              type="button"
              onClick={dismissPrompt}
              aria-label="Dismiss"
              className="inline-flex h-5 w-5 items-center justify-center rounded text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="h-3 w-3"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <div className="mt-2 flex flex-col gap-1">
            <button
              type="button"
              onClick={(event) => chooseFresh(event, true)}
              className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white transition hover:bg-emerald-500"
            >
              Just watched
            </button>
            <button
              type="button"
              onClick={(event) => chooseFresh(event, false)}
              className="rounded border border-zinc-600 px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-amber-500 hover:text-amber-300"
            >
              Watched before
            </button>
          </div>
        </div>
      ) : null}

      {confirmRemoveOpen
        ? createPortal(
            <div
              className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
              onClick={() => setConfirmRemoveOpen(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={confirmTitleId}
                className="w-full max-w-sm rounded-2xl border border-zinc-700 bg-zinc-900 p-6 shadow-2xl"
                onClick={(event) => event.stopPropagation()}
              >
                <h2
                  id={confirmTitleId}
                  className="text-lg font-semibold text-zinc-100"
                >
                  Remove from watched?
                </h2>
                <p className="mt-2 text-sm text-zinc-400">
                  This takes the series off your watched list and updates your
                  stats and hours.
                </p>
                <div className="mt-6 flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveOpen(false)}
                    disabled={busy}
                    className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmRemoveOpen(false);
                      void performToggle();
                    }}
                    disabled={busy}
                    className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Remove
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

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
