'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { UserProfile } from '@/lib/api-client';
import { avatarUrl } from '@/lib/avatar';
import { recordPuzzleShare } from '@/lib/puzzle-api';
import {
  buildCaption,
  PENDING_SHARE_KEY,
  shareToNetwork,
  type PendingShare,
  type ShareNetwork,
} from '@/lib/puzzle-share';
import { PuzzleShareCard } from '@/components/puzzle-share-card';

interface PuzzleCelebrationProps {
  open: boolean;
  onClose: () => void;
  puzzleId: number;
  puzzleNumber: number;
  points: number;
  total: number | null;
  guest: boolean;
  user: UserProfile | null;
  watchedHours: number | null;
}

const NETWORKS: Array<{ id: ShareNetwork; label: string }> = [
  { id: 'x', label: 'X' },
  { id: 'telegram', label: 'Telegram' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'instagram', label: 'Instagram' },
];

function NetworkIcon({ network }: { network: ShareNetwork }) {
  if (network === 'x') {
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="h-5 w-5 fill-current"
      >
        <path d="M18.9 2H22l-6.8 7.8L23 22h-6.3l-4.9-6.4L6.2 22H3l7.3-8.3L1.5 2h6.4l4.4 5.8L18.9 2zm-1.1 18h1.7L7.1 3.8H5.3L17.8 20z" />
      </svg>
    );
  }

  if (network === 'telegram') {
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="h-5 w-5 fill-current"
      >
        <path d="M21.9 4.1 2.7 11.5c-1.1.4-1.1 1.1-.2 1.4l4.9 1.5 1.9 5.8c.2.6.4.8.9.8.4 0 .6-.2.9-.5l2.4-2.3 4.9 3.6c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.2-.5-1.8-1.3-1.3zM7.9 14.3l10.1-6.4c.4-.3.8-.1.5.2l-8.7 7.8-.3 3.5-1.6-5.1z" />
      </svg>
    );
  }

  if (network === 'whatsapp') {
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="h-5 w-5 fill-current"
      >
        <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.2.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.5-.9.1-.2.1-.4 0-.5l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.7.7-.9 1.6-.7 2.5.5 1.9 1.8 3.5 3.4 4.6 1.2.8 2.3 1.3 3.6 1.4.7 0 1.6-.3 2.1-.9.2-.3.3-.6.3-.9 0-.2 0-.4-.1-.5-.1-.2-.4-.3-.6-.4z" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-5 w-5 fill-current"
    >
      <path d="M12 2.2c3.2 0 3.6 0 4.9.1 1.2.1 1.8.3 2.2.4.6.2 1 .5 1.4.9.4.4.7.8.9 1.4.2.4.4 1 .4 2.2.1 1.3.1 1.7.1 4.9s0 3.6-.1 4.9c-.1 1.2-.3 1.8-.4 2.2-.2.6-.5 1-.9 1.4-.4.4-.8.7-1.4.9-.4.2-1 .4-2.2.4-1.3.1-1.7.1-4.9.1s-3.6 0-4.9-.1c-1.2-.1-1.8-.3-2.2-.4-.6-.2-1-.5-1.4-.9-.4-.4-.7-.8-.9-1.4-.2-.4-.4-1-.4-2.2C2.2 15.6 2.2 15.2 2.2 12s0-3.6.1-4.9c.1-1.2.3-1.8.4-2.2.2-.6.5-1 .9-1.4.4-.4.8-.7 1.4-.9.4-.2 1-.4 2.2-.4C8.4 2.2 8.8 2.2 12 2.2zm0 2.1c-3.1 0-3.5 0-4.7.1-.9 0-1.4.2-1.7.3-.4.2-.7.4-1 .6-.3.3-.5.6-.6 1-.1.3-.2.8-.3 1.7-.1 1.2-.1 1.6-.1 4.7s0 3.5.1 4.7c0 .9.2 1.4.3 1.7.2.4.4.7.6 1 .3.3.6.5 1 .6.3.1.8.2 1.7.3 1.2.1 1.6.1 4.7.1s3.5 0 4.7-.1c.9 0 1.4-.2 1.7-.3.4-.2.7-.4 1-.6.3-.3.5-.6.6-1 .1-.3.2-.8.3-1.7.1-1.2.1-1.6.1-4.7s0-3.5-.1-4.7c0-.9-.2-1.4-.3-1.7-.2-.4-.4-.7-.6-1-.3-.3-.6-.5-1-.6-.3-.1-.8-.2-1.7-.3-1.2-.1-1.6-.1-4.7-.1zm0 3.5a5.2 5.2 0 1 1 0 10.4 5.2 5.2 0 0 1 0-10.4zm0 2.1a3.1 3.1 0 1 0 0 6.2 3.1 3.1 0 0 0 0-6.2zm6.7-2.6a1.2 1.2 0 1 1-2.4 0 1.2 1.2 0 0 1 2.4 0z" />
    </svg>
  );
}

export function PuzzleCelebration({
  open,
  onClose,
  puzzleId,
  puzzleNumber,
  points,
  total,
  guest,
  user,
  watchedHours,
}: PuzzleCelebrationProps) {
  const router = useRouter();
  const [promptNetwork, setPromptNetwork] = useState<ShareNetwork | null>(null);
  const [busyNetwork, setBusyNetwork] = useState<ShareNetwork | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPromptNetwork(null);
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);

    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  const cardData = {
    guest,
    points,
    total: guest ? null : total,
    puzzleNumber,
    name: guest ? null : (user?.name ?? null),
    avatar: guest
      ? null
      : user
        ? avatarUrl(user.id, user.avatar?.version)
        : null,
    watchedHours: guest ? null : watchedHours,
    variant: '1x1' as const,
  };

  async function performShare(network: ShareNetwork, asGuest: boolean) {
    setBusyNetwork(network);
    setNotice(null);

    try {
      if (!asGuest) {
        void recordPuzzleShare(puzzleId, network).catch(() => {});
      }

      const data = asGuest
        ? {
            ...cardData,
            guest: true,
            total: null,
            name: null,
            avatar: null,
            watchedHours: null,
          }
        : cardData;
      const mode = await shareToNetwork(network, data);

      if (mode === 'image') {
        setNotice(
          'Card image opened in a new tab — caption copied to your clipboard.',
        );
      } else if (mode === 'intent') {
        setNotice('Opening the network with your post…');
      }
    } catch {
      setNotice('Could not open the share flow. Please try again.');
    } finally {
      setBusyNetwork(null);
      window.setTimeout(() => setNotice(null), 4000);
    }
  }

  function requestShare(network: ShareNetwork) {
    if (guest) {
      setPromptNetwork(network);
      return;
    }

    void performShare(network, false);
  }

  function stayAnonymous() {
    const network = promptNetwork;
    setPromptNetwork(null);

    if (network) {
      void performShare(network, true);
    }
  }

  function closeCelebration() {
    setPromptNetwork(null);
    onClose();
  }

  function goLogIn() {
    const network = promptNetwork;

    if (network) {
      const pending: PendingShare = {
        network,
        puzzleId,
        puzzleNumber,
        points,
      };

      try {
        window.sessionStorage.setItem(
          PENDING_SHARE_KEY,
          JSON.stringify(pending),
        );
      } catch {
        // Ignore storage failures.
      }
    }

    router.push(
      `/auth/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`,
    );
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/75 px-4 py-8 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="puzzle-celebration-title"
      onClick={closeCelebration}
    >
      <div
        className="relative my-auto w-full max-w-lg rounded-2xl border border-emerald-700/50 bg-zinc-950 p-5 shadow-2xl sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={closeCelebration}
          aria-label="Close"
          className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition hover:bg-zinc-800 hover:text-white"
        >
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
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        <div className="text-center">
          <span className="celeb-pop mx-auto flex h-24 w-24 items-center justify-center rounded-full border-2 border-emerald-500 bg-emerald-950 text-emerald-400 shadow-lg shadow-emerald-950/60">
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="h-12 w-12"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </span>
          <h2
            id="puzzle-celebration-title"
            className="celeb-rise mt-4 text-2xl font-extrabold tracking-tight text-zinc-50 sm:text-3xl"
          >
            You guessed it right!
          </h2>
          <p className="celeb-rise mt-1.5 text-sm text-zinc-400">
            Puzzle #{puzzleNumber} solved — you earned{' '}
            <span className="font-semibold text-amber-300">
              {points} points
            </span>
            {!guest && total !== null ? (
              <> · total now {total.toLocaleString('en-US')}</>
            ) : null}
            .
          </p>
        </div>

        <PuzzleShareCard data={cardData} className="mt-5" />

        <div className="mt-4 flex justify-center gap-2">
          {NETWORKS.map((network) => (
            <button
              key={network.id}
              type="button"
              onClick={() => requestShare(network.id)}
              disabled={busyNetwork !== null}
              aria-label={`Share on ${network.label}`}
              title={`Share on ${network.label}`}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-zinc-700 bg-zinc-900 text-zinc-200 transition hover:-translate-y-0.5 hover:border-amber-400 hover:text-amber-300 disabled:cursor-wait disabled:opacity-50"
            >
              <NetworkIcon network={network.id} />
            </button>
          ))}
        </div>

        {notice ? (
          <p className="mt-3 text-center text-xs text-zinc-400" role="status">
            {notice}
          </p>
        ) : null}

        <p className="mt-3 text-center text-[11px] text-zinc-600">
          {buildCaption(cardData)}
        </p>

        {guest && promptNetwork ? (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 px-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="guest-share-title"
              className="w-full max-w-md rounded-2xl border border-zinc-700 bg-zinc-900 p-6 shadow-2xl"
            >
              <h3
                id="guest-share-title"
                className="text-lg font-semibold text-zinc-100"
              >
                Share with your name?
              </h3>
              <p className="mt-2 text-sm text-zinc-400">
                If you want to share your total points and the card with your
                name and avatar, log in. You can also keep it anonymous.
              </p>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPromptNetwork(null)}
                  className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={stayAnonymous}
                  className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-amber-500 hover:text-amber-300"
                >
                  Stay anonymous
                </button>
                <button
                  type="button"
                  onClick={goLogIn}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500"
                >
                  Log in
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
