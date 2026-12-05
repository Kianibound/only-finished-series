'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { UserProfile } from '@/lib/api-client';
import { avatarUrl } from '@/lib/avatar';
import { recordPuzzleShare } from '@/lib/puzzle-api';
import {
  buildCaption,
  NETWORK_VARIANTS,
  PENDING_SHARE_KEY,
  SHARE_VARIANTS,
  prefetchPuzzleShare,
  shareImagePath,
  shareToNetwork,
  type PendingShare,
  type ShareNetwork,
  type ShareVariant,
} from '@/lib/puzzle-share';
import {
  NetworkIcon,
  SHARE_NETWORK_OPTIONS,
} from '@/components/share-networks';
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
  const [previewVariant, setPreviewVariant] = useState<ShareVariant>('16x9');
  const [previewFailed, setPreviewFailed] = useState(false);

  const cardData = useMemo(
    () => ({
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
    }),
    [guest, points, puzzleNumber, total, user, watchedHours],
  );

  useEffect(() => {
    if (!open) {
      return;
    }

    prefetchPuzzleShare(cardData);
  }, [cardData, open]);

  useEffect(() => {
    // A new card (or a different size) gets a fresh preview attempt.
    setPreviewFailed(false);
  }, [cardData, previewVariant]);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPromptNetwork(null);
        setPreviewVariant('16x9');
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);

    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  async function performShare(network: ShareNetwork, asGuest: boolean) {
    setBusyNetwork(network);
    setNotice(null);
    setPreviewVariant(NETWORK_VARIANTS[network]);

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
    setPreviewVariant(NETWORK_VARIANTS[network]);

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
    setPreviewVariant('16x9');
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

        {previewFailed ? (
          <PuzzleShareCard data={cardData} className="mt-5" />
        ) : (
          <div className="mt-5 flex justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={shareImagePath(cardData, previewVariant)}
              src={shareImagePath(cardData, previewVariant)}
              alt="Puzzle share card preview"
              width={SHARE_VARIANTS[previewVariant].width}
              height={SHARE_VARIANTS[previewVariant].height}
              onError={() => setPreviewFailed(true)}
              className="max-h-[420px] w-auto max-w-full rounded-2xl border border-zinc-800"
            />
          </div>
        )}

        <div className="mt-4 flex justify-center gap-2">
          {SHARE_NETWORK_OPTIONS.map((network) => (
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
