'use client';

import { useEffect, useState } from 'react';
import {
  NetworkIcon,
  SHARE_NETWORK_OPTIONS,
} from '@/components/share-networks';
import { Button, MutedText, Skeleton } from '@/components/ui';
import { recordRecapShare } from '@/lib/recap-api';
import {
  buildRecapCaption,
  prefetchRecapShare,
  recapShareImagePath,
  shareRecapToNetwork,
  type RecapCardData,
} from '@/lib/recap-share';
import {
  NETWORK_VARIANTS,
  SHARE_VARIANTS,
  type ShareNetwork,
  type ShareVariant,
} from '@/lib/share';

interface RecapShareModalProps {
  open: boolean;
  onClose: () => void;
  period: string;
  data: RecapCardData;
}

export function RecapShareModal({
  open,
  onClose,
  period,
  data,
}: RecapShareModalProps) {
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

  const previewPath = recapShareImagePath(data, previewVariant);
  const previewFailed = failedPreviewPath === previewPath;
  const previewLoaded = loadedPreviewPath === previewPath;

  function retryPreview() {
    setFailedPreviewPath(null);
    setPreviewRetryKey((key) => key + 1);
  }

  function closeModal() {
    setPreviewVariant('16x9');
    onClose();
  }

  useEffect(() => {
    if (!open) {
      return;
    }

    prefetchRecapShare(data);
  }, [data, open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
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

  async function performShare(network: ShareNetwork): Promise<void> {
    setBusyNetwork(network);
    setNotice(null);
    setPreviewVariant(NETWORK_VARIANTS[network]);

    // Instagram opens a new tab with manual steps, so its notice stays up
    // longer than the others.
    let isInstagram = false;

    try {
      void recordRecapShare(period, network).catch(() => {});
      const mode = await shareRecapToNetwork(network, data);

      if (mode === 'image') {
        setNotice(
          'Card image opened in a new tab — caption copied to your clipboard.',
        );
      } else if (mode === 'instagram') {
        isInstagram = true;
        setNotice(
          'Instagram is open — your recap card was downloaded. Upload it as a post or story, then paste the caption (already copied).',
        );
      } else if (mode === 'intent') {
        setNotice('Opening the network with your recap…');
      }
    } catch {
      setNotice('Could not open the share flow. Please try again.');
    } finally {
      setBusyNetwork(null);
      window.setTimeout(() => setNotice(null), isInstagram ? 10000 : 4000);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-black/75 px-4 py-8 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recap-share-title"
      onClick={closeModal}
    >
      <div
        className="relative my-auto w-full max-w-lg rounded-2xl border border-amber-800/50 bg-zinc-950 p-5 shadow-2xl sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={closeModal}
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

        <h2
          id="recap-share-title"
          className="text-xl font-extrabold tracking-tight text-zinc-50"
        >
          Share your recap
        </h2>
        <MutedText className="mt-1">
          Pick a network — the card travels with the post. Series titles never
          appear on recap cards.
        </MutedText>

        {previewFailed ? (
          <div className="mt-4 text-center">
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
                alt="Recap share card preview"
                width={SHARE_VARIANTS[previewVariant].width}
                height={SHARE_VARIANTS[previewVariant].height}
                onLoad={() => setLoadedPreviewPath(previewPath)}
                onError={() => setFailedPreviewPath(previewPath)}
                className={
                  previewLoaded
                    ? 'max-h-[420px] w-auto max-w-full rounded-2xl border border-zinc-800'
                    : 'invisible max-h-[420px] w-auto max-w-full rounded-2xl border border-zinc-800'
                }
              />
            </div>
          </div>
        )}

        <div className="mt-4 flex justify-center gap-2">
          {SHARE_NETWORK_OPTIONS.map((network) => (
            <button
              key={network.id}
              type="button"
              onClick={() => void performShare(network.id)}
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
          {buildRecapCaption(data)}
        </p>
      </div>
    </div>
  );
}
