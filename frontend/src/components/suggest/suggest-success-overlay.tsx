'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { SectionTitle } from '@/components/ui';

interface SuggestSuccessOverlayProps {
  open: boolean;
  onDismiss: () => void;
}

const AUTO_DISMISS_MS = 3000;

function subscribeToNothing(): () => void {
  return () => {};
}

export function SuggestSuccessOverlay({
  open,
  onDismiss,
}: SuggestSuccessOverlayProps) {
  const isClient = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );

  useEffect(() => {
    if (!open) {
      return;
    }

    const timeout = setTimeout(onDismiss, AUTO_DISMISS_MS);

    return () => clearTimeout(timeout);
  }, [open, onDismiss]);

  if (!isClient || !open) {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm"
      onClick={onDismiss}
    >
      <div
        role="status"
        aria-live="polite"
        className="suggest-pop w-full max-w-sm rounded-2xl border border-emerald-500/60 bg-emerald-950/95 p-8 text-center shadow-2xl"
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="mx-auto h-12 w-12 text-emerald-400"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M8.5 12.5l2.5 2.5 4.5-5" />
        </svg>
        <SectionTitle as="p" className="mt-4 text-emerald-100">
          Series submitted
        </SectionTitle>
        <p className="mt-1 text-sm text-emerald-200/80">
          It will be added after review.
        </p>
        <p className="mt-5 text-xs text-emerald-300/60">
          Click anywhere to dismiss
        </p>
      </div>
    </div>,
    document.body,
  );
}
