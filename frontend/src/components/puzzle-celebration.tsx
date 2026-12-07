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
import { Button, MutedText, SectionTitle, Skeleton } from '@/components/ui';

interface PuzzleCelebrationProps {
  open: boolean;
  onClose: () => void;
  puzzleId: number;
  puzzleNumber: number;
  points: number;
  total: number | null;
  /** The guess (1-5) that solved the puzzle, or null for a loss. */
  solvedOn: number | null;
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
  solvedOn,
  guest,
  user,
  watchedHours,
}: PuzzleCelebrationProps) {
  const router = useRouter();
  const [promptNetwork, setPromptNetwork] = useState<ShareNetwork | null>(null);
  const [busyNetwork, setBusyNetwork] = useState<ShareNetwork | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewVariant, setPreviewVariant] = useState<ShareVariant>('16x9');
  const [failedPreviewPath, setFailedPreviewPath] = useState<string | null>(
    null,
  );
  const [loadedPreviewPath, setLoadedPreviewPath] = useState<string | null>(
    null,
  );
  const [previewRetryKey, setPreviewRetryKey] = useState(0);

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
      solvedOn,
      variant: '1x1' as const,
    }),
    [guest, points, puzzleNumber, solvedOn, total, user, watchedHours],
  );

  // The preview is "failed" only for the exact image path that failed, so a
  // new card (or a different size) gets a fresh preview attempt.
  const previewPath = shareImagePath(cardData, previewVariant);
  const previewFailed = failedPreviewPath === previewPath;
  // The preview is "loaded" only for the exact image path that loaded, so a
  // new card (or a different size) shows the skeleton until it is ready.
  const previewLoaded = loadedPreviewPath === previewPath;

  useEffect(() => {
    if (!open) {
      return;
    }

    prefetchPuzzleShare(cardData);
  }, [cardData, open]);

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

    // Instagram opens a new tab with manual steps, so its notice stays up
    // longer than the others.
    let isInstagram = false;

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
      } else if (mode === 'instagram') {
        isInstagram = true;
        setNotice(
          'Instagram is open — your card was downloaded. Upload it as a post or story, then paste the caption (already copied).',
        );
      } else if (mode === 'intent') {
        setNotice('Opening the network with your post…');
      }
    } catch {
      setNotice('Could not open the share flow. Please try again.');
    } finally {
      setBusyNetwork(null);
      window.setTimeout(() => setNotice(null), isInstagram ? 10000 : 4000);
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

  function retryPreview() {
    setFailedPreviewPath(null);
    setPreviewRetryKey((key) => key + 1);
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
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="puzzle-celebration-title"
      onClick={closeCelebration}
    >
      <div
        className="relative w-full max-w-lg rounded-2xl border border-emerald-700/50 bg-zinc-950 p-5 shadow-2xl sm:p-6"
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
          <span className="celeb-pop mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-emerald-500 bg-emerald-950 text-emerald-400 shadow-lg shadow-emerald-950/60">
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="h-8 w-8"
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
            className="celeb-rise mt-3 text-xl font-extrabold tracking-tight text-zinc-50 sm:text-2xl"
          >
            You guessed it right!
          </h2>
          <MutedText className="celeb-rise mt-1.5">
            Puzzle #{puzzleNumber} solved — you earned{' '}
            <span className="font-semibold text-amber-300">
              {points} points
            </span>
            {!guest && total !== null ? (
              <> · total now {total.toLocaleString('en-US')}</>
            ) : null}
            .
          </MutedText>
        </div>

        {previewFailed ? (
          <>
            <PuzzleShareCard data={cardData} className="mt-4" />
            <div className="mt-3 text-center">
              <p className="text-sm text-zinc-400">
                Could not generate the card. Try again.
              </p>
              <Button
                variant="ghost"
                size="md"
                type="button"
                onClick={retryPreview}
                className="mt-2"
              >
                Retry
              </Button>
            </div>
          </>
        ) : (
          <div className="mt-4 flex justify-center">
            <div className="relative w-fit max-w-full">
              {!previewLoaded && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-2xl border border-zinc-800 bg-zinc-950 px-3">
                  <Skeleton className="h-16 w-2/3" />
                  <p
                    className="text-center text-sm text-zinc-400"
                    role="status"
                  >
                    Generating your card…
                  </p>
                </div>
              )}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={`${previewPath}-${previewRetryKey}`}
                src={previewPath}
                alt="Puzzle share card preview"
                width={SHARE_VARIANTS[previewVariant].width}
                height={SHARE_VARIANTS[previewVariant].height}
                onLoad={() => setLoadedPreviewPath(previewPath)}
                onError={() => setFailedPreviewPath(previewPath)}
                className={
                  previewLoaded
                    ? 'max-h-[300px] w-auto max-w-full rounded-2xl border border-zinc-800'
                    : 'invisible max-h-[300px] w-auto max-w-full rounded-2xl border border-zinc-800'
                }
              />
            </div>
          </div>
        )}

        <p className="mt-4 text-center text-sm font-medium text-zinc-200">
          Show off your score — share your card and challenge your friends to
          beat it!
        </p>

        <div className="mt-3 flex justify-center gap-2">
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

        <p className="mt-2 text-center text-[11px] text-zinc-600">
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
              <SectionTitle
                as="h3"
                id="guest-share-title"
                className="text-zinc-100"
              >
                Share with your name?
              </SectionTitle>
              <MutedText className="mt-2">
                If you want to share your total points and the card with your
                name and avatar, log in. You can also keep it anonymous.
              </MutedText>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <Button
                  variant="ghost"
                  size="md"
                  type="button"
                  onClick={() => setPromptNetwork(null)}
                >
                  Cancel
                </Button>
                <Button
                  variant="ghost"
                  size="md"
                  hoverTone="amber"
                  type="button"
                  onClick={stayAnonymous}
                >
                  Stay anonymous
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  type="button"
                  onClick={goLogIn}
                >
                  Log in
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
