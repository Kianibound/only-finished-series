'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import {
  Button,
  ModalCloseButton,
  MutedText,
  SectionTitle,
  buttonClasses,
} from '@/components/ui';

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
}

function subscribeToNothing(): () => void {
  return () => {};
}

export function LoginModal({
  open,
  onClose,
  title = 'Log in to bookmark',
  description = 'Bookmarks are saved to your watchlist. Log in or create an account to keep them.',
}: LoginModalProps) {
  const titleId = useId();
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const isClient = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    cancelRef.current?.focus();

    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!isClient) {
    return null;
  }

  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm transition-opacity duration-200 ease-out ${
        open ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
      onClick={onClose}
      aria-hidden={!open}
      inert={!open}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative w-full max-w-md rounded-2xl border border-zinc-700 bg-zinc-900 p-6 shadow-2xl transition duration-200 ease-out ${
          open
            ? 'translate-y-0 scale-100 opacity-100'
            : 'translate-y-2 scale-95 opacity-0'
        }`}
        onClick={(event) => event.stopPropagation()}
      >
        <ModalCloseButton
          onClick={onClose}
          className="absolute right-3 top-3"
        />
        <SectionTitle id={titleId} className="pr-14 text-zinc-100">
          {title}
        </SectionTitle>
        <MutedText className="mt-2">{description}</MutedText>

        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button
            variant="ghost"
            size="md"
            ref={cancelRef}
            type="button"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Link href="/auth/login" className={buttonClasses('primary', 'md')}>
            Log in / Register
          </Link>
        </div>
      </div>
    </div>,
    document.body,
  );
}
