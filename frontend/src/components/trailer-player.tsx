'use client';

import Image from 'next/image';
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { cardClasses } from '@/components/ui';

interface TrailerPlayerProps {
  title: string;
  trailer: { site: string; key: string } | null;
}

function subscribeToNothing(): () => void {
  return () => {};
}

export function TrailerPlayer({ title, trailer }: TrailerPlayerProps) {
  const [open, setOpen] = useState(false);
  const [thumbStage, setThumbStage] = useState(0);
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement | null>(null);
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
        setOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    closeRef.current?.focus();

    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  if (!trailer || trailer.site !== 'YouTube' || !trailer.key.trim()) {
    return null;
  }

  const thumbFile = thumbStage === 0 ? 'hqdefault' : 'mqdefault';
  const watchButton = (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={`Play trailer for ${title}`}
      className={`${cardClasses('default', 'none')} group relative mt-3 block aspect-video w-full max-w-md overflow-hidden`}
    >
      {thumbStage < 2 ? (
        <Image
          key={thumbFile}
          src={`https://i.ytimg.com/vi/${trailer.key}/${thumbFile}.jpg`}
          alt={`${title} trailer thumbnail`}
          fill
          sizes="(max-width: 768px) 100vw, 448px"
          className="object-cover transition group-hover:opacity-80"
          onError={() => setThumbStage((stage) => stage + 1)}
        />
      ) : (
        <span className="absolute inset-0 bg-zinc-900" aria-hidden="true" />
      )}
      <span className="absolute inset-0 bg-black/30 transition group-hover:bg-black/20" />
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/70 text-white ring-2 ring-white/70 transition group-hover:bg-emerald-600/90">
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="ml-1 h-6 w-6 fill-current"
          >
            <path d="M8 5v14l11-7z" />
          </svg>
        </span>
      </span>
      <span className="absolute bottom-2 left-2 rounded bg-black/70 px-2 py-1 text-xs text-zinc-100">
        Watch trailer
      </span>
    </button>
  );

  if (!isClient || !open) {
    return watchButton;
  }

  return (
    <>
      {watchButton}
      {createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="w-full max-w-3xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-2">
              <p
                id={titleId}
                className="truncate text-sm font-medium text-zinc-100"
              >
                {title} — trailer
              </p>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close trailer"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-900/80 text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
              >
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  className="h-5 w-5"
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

            <div className="aspect-video w-full overflow-hidden rounded-xl border border-zinc-700 bg-black shadow-2xl">
              <iframe
                key={trailer.key}
                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(
                  trailer.key,
                )}?autoplay=1&rel=0`}
                title={`${title} trailer`}
                className="h-full w-full"
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
              />
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
