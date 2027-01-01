'use client';

import { useEffect } from 'react';

interface AvatarUpdatedToastProps {
  open: boolean;
  onDismiss: () => void;
}

const AUTO_DISMISS_MS = 4000;

export function AvatarUpdatedToast({
  open,
  onDismiss,
}: AvatarUpdatedToastProps) {
  useEffect(() => {
    if (!open) {
      return;
    }

    const timer = window.setTimeout(onDismiss, AUTO_DISMISS_MS);

    return () => window.clearTimeout(timer);
  }, [onDismiss, open]);

  if (!open) {
    return null;
  }

  return (
    <button
      type="button"
      role="status"
      aria-live="polite"
      aria-label="Avatar updated. Click to dismiss."
      onClick={onDismiss}
      className="toast-rise fixed bottom-[calc(var(--footer-clearance)+1.25rem+env(safe-area-inset-bottom))] left-1/2 z-[70] flex cursor-pointer items-center gap-2 rounded-full border border-emerald-500/60 bg-emerald-950/95 px-4 py-2.5 text-sm font-semibold text-emerald-200 shadow-lg shadow-emerald-950/40 backdrop-blur transition hover:border-emerald-400 hover:text-emerald-100"
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M20 6 9 17l-5-5" />
      </svg>
      Avatar updated
    </button>
  );
}
