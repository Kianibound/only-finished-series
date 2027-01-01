'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { MouseEvent } from 'react';
import { ConfirmModal } from '@/components/confirm-modal';
import { LoginModal } from '@/components/login-modal';
import { useCurrentUser } from '@/lib/use-current-user';
import { useWatchedState } from '@/lib/watched-state';
import { Button } from '@/components/ui';
import { useAnchoredMenu } from '@/components/ui/anchored-menu';

/**
 * card = overlay on the poster (rail cards, celebrate + bottom prompt
 * over the poster); detail = 44px round button with the choice modal;
 * chip = labelled pill; compact = 28px round button; inline = 40px
 * round button in a card info column beside the score (Top 100) —
 * anchored popover prompt like chip, no poster overlay, above the
 * card's stretched link so it never navigates.
 */
type WatchedVariant = 'card' | 'detail' | 'chip' | 'compact' | 'inline';

interface WatchedButtonProps {
  tmdbId: number;
  variant?: WatchedVariant;
  fullWidth?: boolean;
  showFlag?: boolean;
  onWatched?: () => void;
}

function subscribeToNothing(): () => void {
  return () => {};
}

function stop(event: MouseEvent<HTMLElement>): void {
  event.preventDefault();
  event.stopPropagation();
}

function EyeIcon({
  active,
  large = false,
}: {
  active: boolean;
  large?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={large ? 'h-[19px] w-[19px]' : 'h-4 w-4'}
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
  const [choiceOpen, setChoiceOpen] = useState(false);
  const [choice, setChoice] = useState<'just' | 'before'>('just');
  const popoverAnchorRef = useRef<HTMLDivElement | null>(null);
  // The "when did you watch it" popover renders in a body portal
  // (fixed, clamped, flipped) so no ancestor stacking context or
  // overflow can cover it.
  const { menuRef: popoverRef, style: popoverStyle } =
    useAnchoredMenu<HTMLDivElement>(
      promptOpen &&
        (variant === 'detail' || variant === 'chip' || variant === 'inline'),
      popoverAnchorRef,
      { width: 224, maxHeight: 240 },
    );
  const isClient = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  useEffect(() => {
    if (
      !promptOpen ||
      (variant !== 'detail' && variant !== 'chip' && variant !== 'inline')
    ) {
      return undefined;
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;

      if (
        popoverAnchorRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }

      setPromptOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setPromptOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [promptOpen, variant, popoverRef]);

  const watched = user ? isWatched(tmdbId) : false;
  const fresh = user ? isFresh(tmdbId) : null;

  const position =
    variant === 'card'
      ? 'btn-icon-c1a absolute bottom-2 right-2 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full'
      : variant === 'detail'
        ? 'btn-icon-c1a relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full'
        : variant === 'inline'
          ? 'btn-icon-c1a relative z-10 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full'
          : variant === 'chip'
            ? 'inline-flex items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition'
            : 'relative inline-flex h-7 w-7 items-center justify-center rounded-full border transition';

  const tone =
    variant === 'chip' && !watched
      ? 'border-zinc-700 text-zinc-300 hover:border-emerald-300 hover:text-white'
      : watched
        ? 'btn-icon-c1a-on'
        : '';

  const label = watched ? 'Remove from watched' : 'Mark as watched';
  const showsText = variant === 'chip';
  const isFreshWatched = fresh === true;

  async function performToggle(markFresh = true): Promise<void> {
    setBusy(true);

    try {
      const next = await toggle(
        tmdbId,
        markFresh,
        markFresh ? new Date().toISOString() : null,
      );

      if (next) {
        setPop(true);
        window.setTimeout(() => setPop(false), 600);

        if (variant === 'card') {
          setCelebrate(true);
          window.setTimeout(() => setCelebrate(false), 720);
        }

        if (variant !== 'compact' && variant !== 'detail') {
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

    if (variant === 'detail') {
      setChoice('just');
      setChoiceOpen(true);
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
      {pop && variant !== 'detail' && variant !== 'chip' ? (
        <span
          aria-hidden="true"
          className="icon-ring-pulse pointer-events-none absolute inset-0 rounded-full border-2 border-emerald-300/80"
        />
      ) : null}
      <span
        className={
          pop && variant !== 'card'
            ? 'watched-icon-pop relative inline-flex'
            : 'relative inline-flex'
        }
      >
        <EyeIcon
          active={watched}
          large={variant === 'detail' || variant === 'inline'}
        />
      </span>
      {showsText ? <span>Watched</span> : null}
    </button>
  );

  const popover = (
    <div
      ref={popoverRef}
      role="group"
      aria-label="When did you watch it?"
      style={popoverStyle}
      className="thin-scroll overflow-auto rounded-lg border border-zinc-700 bg-zinc-950/95 p-2.5 shadow-xl"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-zinc-300">
          When did you watch it?
        </p>
        <button
          type="button"
          onClick={dismissPrompt}
          aria-label="Dismiss"
          className="inline-flex h-8 w-8 items-center justify-center rounded text-zinc-500 transition hover:bg-zinc-800 hover:text-white"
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
        <Button
          variant="primary"
          size="sm"
          type="button"
          onClick={(event) => chooseFresh(event, true)}
          className="flex-1"
        >
          Just watched
        </Button>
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
      {variant === 'detail' || variant === 'chip' || variant === 'inline' ? (
        <>
          <div
            ref={popoverAnchorRef}
            className={`relative inline-flex shrink-0 ${fullWidth ? 'flex-1' : ''}`}
          >
            {button}
            {promptOpen && isClient
              ? createPortal(popover, document.body)
              : null}
          </div>
          {/* Inline is icon-only in a tight info row: no flag chip. */}
          {showFlag && variant !== 'inline' ? flagChip : null}
        </>
      ) : (
        button
      )}

      {celebrate && variant === 'card' ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center motion-reduce:hidden"
        >
          <span className="watched-pop glossy-fill inline-flex h-20 w-20 items-center justify-center rounded-full ring-4 ring-emerald-300/40 sm:h-24 sm:w-24">
            <BigCheck />
          </span>
        </span>
      ) : null}

      {promptOpen && variant === 'card' ? (
        <div
          role="group"
          aria-label="When did you watch it?"
          className="absolute inset-x-0 bottom-0 z-30 border-t border-white/10 bg-black/85 p-2"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-zinc-200">
              When did you watch it?
            </p>
            <button
              type="button"
              onClick={dismissPrompt}
              aria-label="Dismiss"
              className="inline-flex h-8 w-8 items-center justify-center rounded text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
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
            <Button
              variant="primary"
              size="xs"
              type="button"
              onClick={(event) => chooseFresh(event, true)}
            >
              Just watched
            </Button>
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

      {choiceOpen && isClient
        ? createPortal(
            <div
              className="modal-overlay modal-fade-in fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-4"
              onClick={(event) => {
                stop(event);
                setChoiceOpen(false);
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Mark as watched"
                className="modal-panel modal-in max-h-[calc(100dvh-2rem)] w-full max-w-[560px] overflow-y-auto p-5 sm:p-6"
                onClick={(event) => event.stopPropagation()}
              >
                <h3 className="text-xl font-extrabold tracking-tight text-zinc-100">
                  Mark as watched
                </h3>
                <p className="mt-2 text-sm leading-6 text-zinc-400">
                  Add it to your watched list? You can score the whole run,
                  ending included.
                </p>
                <div
                  className="mt-5 grid gap-2.5 sm:grid-cols-2"
                  role="radiogroup"
                  aria-label="When did you watch it?"
                >
                  {(
                    [
                      ['just', 'Just watched', 'Finished it recently'],
                      ['before', 'Watched before', 'Saw it earlier'],
                    ] as const
                  ).map(([value, title, hint]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={choice === value}
                      onClick={(event) => {
                        stop(event);
                        setChoice(value);
                      }}
                      className={`flex items-center gap-3 rounded-xl border p-4 text-left transition duration-200 ease-out hover:-translate-y-0.5 ${
                        choice === value
                          ? 'border-emerald-300 bg-emerald-300/[0.12] ring-1 ring-emerald-300/50'
                          : 'border-zinc-800 bg-white/[0.04] hover:border-emerald-300'
                      }`}
                    >
                      <EyeIcon active={choice === value} large />
                      <span className="min-w-0 flex-1">
                        <b className="block text-[15px] text-zinc-100">
                          {title}
                        </b>
                        <span className="text-[13px] text-zinc-400">
                          {hint}
                        </span>
                      </span>
                      {choice === value ? (
                        <span
                          aria-hidden="true"
                          className="flex h-6 w-6 flex-none items-center justify-center rounded-full border border-emerald-300 text-sm font-bold text-emerald-200"
                        >
                          ✓
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>
                <div className="mt-5 flex flex-wrap justify-end gap-2.5">
                  <Button
                    variant="ghost"
                    size="md"
                    type="button"
                    onClick={(event) => {
                      stop(event);
                      setChoiceOpen(false);
                    }}
                    disabled={busy}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    size="md"
                    type="button"
                    disabled={busy}
                    onClick={(event) => {
                      stop(event);
                      setChoiceOpen(false);
                      void performToggle(choice === 'just');
                    }}
                  >
                    Save
                  </Button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      {/*
        The modal renders inside the series card link. Its dialog stops the
        click from bubbling, but that alone does not stop the browser from
        following the link — so confirming (or cancelling) would navigate to
        the detail page. Catch the click in the capture phase and prevent
        its default before it reaches the button; the modal itself is
        untouched and still opens, confirms and closes the same way.

        The wrapper is `contents` (display: contents) on purpose: the modal
        is fixed-position, so this div is empty in normal flow — but as a
        plain block div it still counts as a grid/flex item wherever
        WatchedButton is placed. Inside the two-column buttons rows
        (profile Watchlist tab, WatchlistCard) it took the second cell and
        pushed Remove onto a row of its own. `contents` keeps the capture
        handler and the DOM structure while removing the phantom item.
      */}
      <div
        className="contents"
        onClickCapture={(event) => {
          event.preventDefault();
        }}
      >
        <ConfirmModal
          open={confirmRemoveOpen}
          title="Remove from watched?"
          message="This takes the series off your watched list and updates your stats and hours. Your score and ending vote for it are removed too."
          confirmLabel="Remove"
          tone="danger"
          busy={busy}
          onConfirm={() => {
            setConfirmRemoveOpen(false);
            void performToggle();
          }}
          onCancel={() => setConfirmRemoveOpen(false)}
        />
      </div>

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
