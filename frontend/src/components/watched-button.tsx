'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { MouseEvent } from 'react';
import { ConfirmModal } from '@/components/confirm-modal';
import { LoginModal } from '@/components/login-modal';
import { useCurrentUser } from '@/lib/use-current-user';
import { useWatchedState } from '@/lib/watched-state';
import { useAnchoredMenu } from '@/components/ui/anchored-menu';

/**
 * card = overlay on the poster (rail cards, celebrate + bottom prompt
 * over the poster); detail = 44px round button;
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

/**
 * The two "when did you watch it?" choices — one shared piece for
 * the anchored popover and the poster-card prompt, so both surfaces
 * always match: equal size (same grid cell, same 44px height),
 * same pill radius and 1px border, centered text. Distinct calm
 * colors per choice: "Just watched" mint-filled (it is also the
 * current selection after one click, shown with a check +
 * aria-pressed), "Watched before" violet outline. C1a family:
 * no glow, border/background brighten on hover, visible focus.
 */
function FreshChoiceButtons({
  busy,
  fresh,
  onChoose,
}: {
  busy: boolean;
  fresh: boolean | null;
  onChoose: (event: MouseEvent<HTMLButtonElement>, value: boolean) => void;
}) {
  const base =
    'inline-flex h-11 min-w-0 items-center justify-center gap-1 rounded-full border px-2 text-center text-xs font-semibold leading-tight transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950 disabled:cursor-wait disabled:opacity-60';
  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        disabled={busy}
        aria-pressed={fresh === true}
        onClick={(event) => onChoose(event, true)}
        className={`${base} ${
          fresh === true
            ? 'border-emerald-300 bg-emerald-300 text-emerald-950 hover:border-emerald-200 hover:bg-emerald-200'
            : 'border-emerald-400/70 bg-transparent text-emerald-300 hover:border-emerald-300 hover:bg-emerald-400/10 hover:text-emerald-200'
        }`}
      >
        {fresh === true ? (
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m5 12.5 4.5 4.5L19 7" />
          </svg>
        ) : null}
        Just watched
      </button>
      <button
        type="button"
        disabled={busy}
        aria-pressed={fresh === false}
        onClick={(event) => onChoose(event, false)}
        className={`${base} ${
          fresh === false
            ? 'border-violet-300 bg-violet-300 text-violet-950 hover:border-violet-200 hover:bg-violet-200'
            : 'border-violet-400/70 bg-transparent text-violet-300 hover:border-violet-300 hover:bg-violet-400/10 hover:text-violet-200'
        }`}
      >
        Watched before
      </button>
    </div>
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
  const [freshError, setFreshError] = useState<string | null>(null);
  const popoverAnchorRef = useRef<HTMLDivElement | null>(null);
  // The "when did you watch it" popover renders in a body portal
  // (fixed, clamped, flipped) so no ancestor stacking context or
  // overflow can cover it. Placement: detail/inline icon buttons
  // sit at the right edge with the score/title directly below, so
  // the popover opens BESIDE the button (left, top-aligned) and
  // never covers that key info; on narrow screens with no room on
  // the left it falls back to below/above, right edges aligned.
  // The chip (full-width, bottom of a card) opens below, flipping
  // above near the viewport bottom / sticky footer.
  const { menuRef: popoverRef, style: popoverStyle } =
    useAnchoredMenu<HTMLDivElement>(
      promptOpen &&
        (variant === 'detail' || variant === 'chip' || variant === 'inline'),
      popoverAnchorRef,
      {
        width: 264,
        maxHeight: 144,
        align: 'end',
        preferSide: variant === 'chip' ? 'below' : 'left',
      },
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

        if (variant !== 'compact') {
          setFreshError(null);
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

    // One click marks watched (just watched) on every variant. The
    // optional "when did you watch it?" prompt appears after marking
    // and can be dismissed — it never gates the mark itself. The
    // just/before distinction stays because watchedAt feeds recaps,
    // the watch goal and watched-list ordering.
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

    if (value && fresh === true) {
      setFreshError(null);
      setPromptOpen(false);
      return;
    }

    setBusy(true);
    setFreshError(null);

    try {
      await setFresh(tmdbId, value);
      setPromptOpen(false);
    } catch {
      // Never silent: keep the prompt open and say it failed, so a
      // click never looks like it did nothing.
      setFreshError('Could not save that — please try again.');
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
    setFreshError(null);

    try {
      await setFresh(tmdbId, !isFreshWatched);
    } catch {
      setFreshError('Could not save that — please try again.');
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

  const dismissButton = (
    <button
      type="button"
      onClick={dismissPrompt}
      aria-label="Dismiss"
      className="-my-1.5 -mr-1.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-800 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
    >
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
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );

  const popover = (
    <div
      ref={popoverRef}
      role="group"
      aria-label="When did you watch it?"
      style={popoverStyle}
      className="thin-scroll overflow-auto rounded-2xl border border-white/10 bg-zinc-950/95 p-3 shadow-xl"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-semibold leading-none text-zinc-100">
          When did you watch it?
        </p>
        {dismissButton}
      </div>
      <div className="mt-2.5">
        <FreshChoiceButtons busy={busy} fresh={fresh} onChoose={chooseFresh} />
      </div>
      {freshError ? (
        <p role="alert" className="mt-2 text-xs font-semibold text-red-300">
          {freshError}
        </p>
      ) : null}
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
          : 'border-violet-400/50 bg-violet-950/40 text-violet-300 hover:bg-violet-900/40'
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
          {freshError && !promptOpen ? (
            <span role="alert" className="text-xs font-semibold text-red-300">
              {freshError}
            </span>
          ) : null}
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
          className="absolute inset-x-0 bottom-0 z-30 border-t border-white/10 bg-black/85 p-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold leading-none text-zinc-100">
              When did you watch it?
            </p>
            {dismissButton}
          </div>
          <div className="mt-2">
            <FreshChoiceButtons
              busy={busy}
              fresh={fresh}
              onChoose={chooseFresh}
            />
          </div>
          {freshError ? (
            <p role="alert" className="mt-2 text-xs font-semibold text-red-300">
              {freshError}
            </p>
          ) : null}
        </div>
      ) : null}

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
