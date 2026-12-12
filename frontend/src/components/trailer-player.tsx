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
import { ModalCloseButton } from '@/components/ui';
import { youtubeThumbnailUrl } from '@/lib/images';

export interface TrailerItem {
  site: string;
  key: string;
  name?: string | null;
}

interface TrailerPlayerProps {
  title: string;
  trailer: TrailerItem | null;
  /** Up to 3 trailers when the API provides them; falls back to `trailer`. */
  trailers?: TrailerItem[] | null;
}

function subscribeToNothing(): () => void {
  return () => {};
}

function trailerLabel(title: string, item: TrailerItem, index: number): string {
  return (
    item.name?.trim() ||
    (index === 0 ? `${title} — trailer` : `Trailer ${index + 1}`)
  );
}

/**
 * Trailer block for 1–3 trailers: a single trailer fills the column
 * with no empty space; with 2–3, a thumbnail switcher sits beside it.
 * Clicking the main thumbnail opens the YouTube player modal.
 */
export function TrailerPlayer({
  title,
  trailer,
  trailers,
}: TrailerPlayerProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [thumbStage, setThumbStage] = useState(0);
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const isClient = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );

  const list = (
    trailers && trailers.length > 0 ? trailers : trailer ? [trailer] : []
  )
    .filter((item) => item.site === 'YouTube' && item.key.trim())
    .slice(0, 3);
  const current = list[Math.min(active, Math.max(0, list.length - 1))];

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

  if (!current) {
    return null;
  }

  const thumbFile = thumbStage === 0 ? 'hqdefault' : 'mqdefault';
  const currentLabel = trailerLabel(
    title,
    current,
    Math.min(active, list.length - 1),
  );

  const mainButton = (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={`Play ${currentLabel}`}
      className="group relative block aspect-video w-full overflow-hidden rounded-xl border border-zinc-800 bg-black text-left"
    >
      {thumbStage < 2 ? (
        <Image
          key={`${current.key}-${thumbFile}`}
          src={youtubeThumbnailUrl(current.key, thumbFile)}
          alt={`${currentLabel} thumbnail`}
          fill
          unoptimized
          loading="lazy"
          decoding="async"
          sizes="(max-width: 1024px) 100vw, 640px"
          className="object-cover brightness-[0.8] transition duration-300 ease-out group-hover:scale-[1.03] group-hover:brightness-[0.94]"
          onError={() => setThumbStage((stage) => stage + 1)}
        />
      ) : (
        <span className="absolute inset-0 bg-zinc-900" aria-hidden="true" />
      )}
      <span className="absolute inset-0 grid place-items-center">
        <span className="glossy-fill grid h-[68px] w-[68px] place-items-center rounded-full transition duration-200 ease-out group-hover:scale-[1.09] group-active:scale-95">
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="ml-[3px] h-[26px] w-[26px] fill-current"
          >
            <path d="M8 5v14l11-7z" />
          </svg>
        </span>
      </span>
      <span className="absolute bottom-3.5 left-[18px] text-[15px] font-bold text-white [text-shadow:0_2px_12px_#000]">
        {currentLabel}
      </span>
    </button>
  );

  const block =
    list.length > 1 ? (
      <div className="grid gap-3.5 sm:grid-cols-[1fr_196px]">
        {mainButton}
        <div className="flex gap-2.5 sm:flex-col">
          {list.map((item, index) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setActive(index);
                setThumbStage(0);
              }}
              aria-label={`Show ${trailerLabel(title, item, index)}`}
              aria-pressed={index === active}
              className={`relative aspect-video flex-1 overflow-hidden rounded-lg border-2 bg-black transition duration-200 ease-out hover:-translate-y-0.5 hover:opacity-100 ${
                index === active
                  ? 'border-emerald-300 opacity-100'
                  : 'border-transparent opacity-70'
              }`}
            >
              <Image
                src={youtubeThumbnailUrl(item.key, 'mqdefault')}
                alt=""
                fill
                unoptimized
                loading="lazy"
                decoding="async"
                sizes="196px"
                className="object-cover"
              />
              <span className="absolute bottom-[7px] left-2.5 text-xs font-bold text-white [text-shadow:0_1px_8px_#000]">
                {trailerLabel(title, item, index)}
              </span>
            </button>
          ))}
        </div>
      </div>
    ) : (
      mainButton
    );

  if (!isClient || !open) {
    return block;
  }

  return (
    <>
      {block}
      {createPortal(
        <div
          className="modal-overlay modal-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="modal-in w-full"
            style={{
              maxWidth:
                'min(56rem, calc(100vw - 2rem), max(16rem, calc((100dvh - 9.5rem) * 16 / 9)))',
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-2">
              <p
                id={titleId}
                className="truncate text-sm font-medium text-zinc-100"
              >
                {currentLabel}
              </p>
              <ModalCloseButton
                ref={closeRef}
                onClick={() => setOpen(false)}
                label="Close trailer"
                iconClassName="h-5 w-5"
                className="bg-zinc-900/80"
              />
            </div>

            <div className="aspect-video w-full overflow-hidden rounded-xl border border-zinc-700 bg-black shadow-2xl">
              <iframe
                key={current.key}
                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(
                  current.key,
                )}?autoplay=1&rel=0&playsinline=1`}
                title={currentLabel}
                className="h-full w-full"
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                allowFullScreen
              />
            </div>

            <div className="flex justify-end pt-2.5">
              <a
                href={`https://www.youtube.com/watch?v=${encodeURIComponent(
                  current.key,
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 text-[13px] font-semibold text-zinc-100 transition duration-200 ease-out hover:-translate-y-px hover:border-emerald-300 hover:text-emerald-300"
              >
                Watch on YouTube
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  className="h-3.5 w-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M7 17 17 7M9 7h8v8" />
                </svg>
              </a>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
