'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { ApiError } from '@/lib/api-client';
import {
  createReport,
  fetchMyReport,
  type ReportReason,
} from '@/lib/reports-api';
import { useCurrentUser } from '@/lib/use-current-user';
import { Button, Input, Label, ModalCloseButton } from '@/components/ui';

const REASON_OPTIONS: {
  value: ReportReason;
  title: string;
  hint: string;
}[] = [
  {
    value: 'CANCELED_NOT_ENDED',
    title: "It's canceled, not ended",
    hint: 'The show was canceled rather than given a planned ending',
  },
  {
    value: 'STATUS_TBD',
    title: 'Status is to be determined',
    hint: 'Its future has not been decided yet',
  },
  {
    value: 'MORE_SEASONS_COMING',
    title: 'It has more seasons coming',
    hint: 'Another season was announced or is in production',
  },
  {
    value: 'NEW_EPISODES_AIRING',
    title: 'New episodes are airing',
    hint: 'It is currently releasing episodes',
  },
  {
    value: 'OTHER',
    title: 'Other',
    hint: 'Something else suggests it is not finished',
  },
];

function subscribeToNothing(): () => void {
  return () => {};
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * "Report not finished" on the series detail page. Anyone may report —
 * guests included, no login redirect. The modal asks for a reason and a
 * required contact email (prefilled when logged in), then shows a
 * thank-you state in the same modal. One report per user per series for
 * signed-in users; the button turns into a quiet "Reported" state.
 */
export function ReportNotFinishedButton({
  tmdbId,
  title,
}: {
  tmdbId: number;
  title?: string;
}) {
  const { user, loading } = useCurrentUser();
  const [reported, setReported] = useState(false);
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [email, setEmail] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const emailId = useId();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const isClient = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );

  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;

    fetchMyReport(tmdbId)
      .then((result) => {
        if (!cancelled) {
          setReported(result.reported);
        }
      })
      .catch(() => {
        // Not knowing the state yet is fine — the server answers
        // "already-reported" on a duplicate.
      });

    return () => {
      cancelled = true;
    };
  }, [user, tmdbId]);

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

  const isReported = user !== null && reported;
  const emailValid = EMAIL_PATTERN.test(email.trim());
  const canSubmit = reason !== null && emailValid && !busy;

  function handleOpen() {
    if (loading || busy || isReported) {
      return;
    }

    setError(null);
    setSent(false);
    setEmailTouched(false);
    // Prefill the signed-in user's email; guests type their own.
    setEmail((current) => current || user?.email || '');
    setOpen(true);
  }

  async function handleSubmit() {
    if (!canSubmit || reason === null) {
      setEmailTouched(true);
      return;
    }

    setBusy(true);
    setError(null);

    try {
      await createReport(tmdbId, { reason, email: email.trim() });
      setReported(true);
      setSent(true);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Could not send the report. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        disabled={loading || busy || isReported}
        className="btn-underline relative inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-semibold text-zinc-400 transition-colors duration-200 ease-out hover:text-red-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:cursor-default disabled:opacity-70"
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
          <path d="M4 21V4h13l-2.5 4L17 12H4" />
        </svg>
        {isReported ? "Reported — we're checking it" : 'Report not finished'}
      </button>

      {open && isClient
        ? createPortal(
            <div
              className="modal-overlay modal-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
              onClick={() => setOpen(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="modal-panel modal-in w-full max-w-[760px] p-5 sm:p-6"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3">
                  <h3
                    id={titleId}
                    className="text-xl font-extrabold tracking-tight text-zinc-100"
                  >
                    {sent ? 'Thanks — report received' : 'Report not finished'}
                  </h3>
                  <ModalCloseButton
                    ref={closeRef}
                    onClick={() => setOpen(false)}
                    label="Close report"
                  />
                </div>

                {sent ? (
                  <div className="px-1 pb-1 pt-2 text-center">
                    <span className="tag-in mx-auto mb-4 grid h-[62px] w-[62px] place-items-center rounded-full border border-emerald-300 bg-emerald-300/15 text-emerald-300">
                      <svg
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                        className="h-7 w-7"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2.4}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="m5 12.5 4.5 4.5L19 7" />
                      </svg>
                    </span>
                    <p className="text-sm leading-6 text-zinc-400">
                      Your report will be reviewed. We&rsquo;ll verify the claim
                      against TMDB, TVmaze and IMDb, and an admin will check it
                      before anything changes. If we need more detail,
                      we&rsquo;ll email you.
                    </p>
                    <div className="mt-5 flex justify-end">
                      <Button
                        variant="primary"
                        size="md"
                        type="button"
                        onClick={() => setOpen(false)}
                      >
                        Close
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="mt-1.5 text-[13px] leading-5 text-zinc-400">
                      What makes you think {title ?? 'this series'} is not
                      actually finished? Pick the closest reason — we verify the
                      claim against TMDB, TVmaze and IMDb, and an admin reviews
                      it before anything is hidden.
                    </p>

                    <div
                      className="mt-4 grid gap-2 sm:grid-cols-2"
                      role="radiogroup"
                      aria-label="Report reason"
                    >
                      {REASON_OPTIONS.map((option, index) => {
                        const selected = reason === option.value;

                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => setReason(option.value)}
                            className={`flex w-full items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition duration-150 ease-out hover:-translate-y-px ${
                              index === REASON_OPTIONS.length - 1
                                ? 'sm:col-span-2'
                                : ''
                            } ${
                              selected
                                ? 'border-emerald-300 bg-emerald-300/15'
                                : 'border-zinc-800 bg-white/[0.04] hover:border-emerald-300'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`grid h-[18px] w-[18px] flex-none place-items-center rounded-full border-2 ${
                                selected
                                  ? 'border-emerald-300'
                                  : 'border-zinc-600'
                              }`}
                            >
                              {selected ? (
                                <span className="h-2 w-2 rounded-full bg-emerald-300" />
                              ) : null}
                            </span>
                            <span>
                              <b className="block text-sm text-zinc-100">
                                {option.title}
                              </b>
                              <span className="mt-0.5 block text-xs leading-[1.4] text-zinc-400">
                                {option.hint}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                      <div className="min-w-0 flex-1">
                        <Label htmlFor={emailId}>
                          Your email <span aria-hidden="true">*</span>
                        </Label>
                        <Input
                          id={emailId}
                          type="email"
                          required
                          autoComplete="email"
                          placeholder="you@example.com"
                          value={email}
                          onChange={(event) => setEmail(event.target.value)}
                          onBlur={() => setEmailTouched(true)}
                          aria-invalid={emailTouched && !emailValid}
                          aria-describedby={`${emailId}-help`}
                          className="h-[46px]"
                        />
                        {emailTouched && !emailValid ? (
                          <p
                            className="mt-1.5 text-[12.5px] text-red-300"
                            role="alert"
                          >
                            Enter a valid email so we can follow up if needed.
                          </p>
                        ) : (
                          <p
                            id={`${emailId}-help`}
                            className="mt-1.5 text-[12.5px] leading-[1.45] text-zinc-400"
                          >
                            Only used if we need more detail about this report.
                          </p>
                        )}
                      </div>

                      <div className="flex flex-none flex-wrap justify-end gap-2.5">
                        <Button
                          variant="ghost"
                          size="md"
                          type="button"
                          onClick={() => setOpen(false)}
                          disabled={busy}
                        >
                          Cancel
                        </Button>
                        <Button
                          variant="primary"
                          size="md"
                          type="button"
                          onClick={() => void handleSubmit()}
                          disabled={!canSubmit}
                        >
                          {busy ? 'Sending…' : 'Send report'}
                        </Button>
                      </div>
                    </div>

                    {error ? (
                      <p className="mt-3 text-sm text-red-300" role="alert">
                        {error}
                      </p>
                    ) : null}
                  </>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
