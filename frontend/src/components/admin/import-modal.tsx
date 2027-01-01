'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  fetchImportStatus,
  pauseImportJob,
  startImportJob,
  type ImportJobKind,
  type ImportJobState,
  type ImportJobStatusResponse,
} from '@/lib/admin-api';

/**
 * Admin Import modal (idea 2): stepper timeline on top, one big central
 * status message, everything inside the modal.
 *
 * Button colour = function, always filled (this modal deliberately does
 * not use the site's outline C1a buttons): mint = weekly / added,
 * blue = deeper / checked, violet = resume / review, amber = good
 * finished series rated 7+ (muted amber = its dry-run preview), slate =
 * close / cancel, soft red only for stopped / error. Pause is violet
 * (it pairs with Resume). Blue, violet and amber
 * use explicit hex values because the site palette remaps the sky scale
 * to violet-silver. No glow anywhere.
 */

type Tone =
  'mint' | 'blue' | 'violet' | 'amber' | 'amberMuted' | 'slate' | 'red';

const TONE_CLASSES: Record<Tone, string> = {
  mint: 'bg-emerald-600 text-emerald-950 hover:bg-emerald-500',
  blue: 'bg-[#7db4d8] text-[#0b1c28] hover:bg-[#93c2e0]',
  violet: 'bg-[#b7a6e8] text-[#1e1533] hover:bg-[#c6b8ee]',
  amber: 'bg-[#e3c26a] text-[#2e2105] hover:bg-[#ecc97e]',
  amberMuted: 'bg-[#6b5a2e] text-[#f5ead0] hover:bg-[#7a6836]',
  slate: 'bg-zinc-700 text-zinc-100 hover:bg-zinc-600',
  red: 'bg-[#e5a49c] text-[#331512] hover:bg-[#ecb3ab]',
};

const CARD_CLASSES: Record<Tone, string> = {
  mint: 'bg-emerald-900 text-emerald-100',
  blue: 'bg-[#2e4d63] text-[#dceef8]',
  violet: 'bg-[#453a63] text-[#e6defa]',
  amber: 'bg-[#5c4d26] text-[#f3e5bb]',
  amberMuted: 'bg-[#4a3f22] text-[#e9dcba]',
  slate: 'bg-zinc-800 text-zinc-200',
  red: 'bg-[#5e3532] text-[#f6dcd8]',
};

const BAR_CLASSES: Record<Tone, string> = {
  mint: 'bg-emerald-500',
  blue: 'bg-[#7db4d8]',
  violet: 'bg-[#b7a6e8]',
  amber: 'bg-[#e3c26a]',
  amberMuted: 'bg-[#a68c46]',
  slate: 'bg-zinc-500',
  red: 'bg-[#e5a49c]',
};

interface FilledButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone: Tone;
  children: ReactNode;
}

/** The one filled, colour-by-function button used across the modal. */
function FilledButton({
  tone,
  className,
  children,
  ...props
}: FilledButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold leading-tight transition-[background-color,transform] duration-200 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 ${TONE_CLASSES[tone]}${className ? ` ${className}` : ''}`}
    >
      {children}
    </button>
  );
}

function CountCard({
  tone,
  label,
  value,
}: {
  tone: Tone;
  label: string;
  value: string;
}) {
  return (
    <div className={`rounded-xl px-4 py-3 text-center ${CARD_CLASSES[tone]}`}>
      <div className="text-2xl font-extrabold tabular-nums leading-none">
        {value}
      </div>
      <div className="mt-1.5 text-[11px] font-semibold uppercase tracking-wide opacity-80">
        {label}
      </div>
    </div>
  );
}

const KIND_LABEL: Record<ImportJobKind, string> = {
  weekly: 'Weekly check',
  deeper: 'Deeper search',
  resume: 'Resume import',
  good: 'Good finished series (7+)',
  'good-dry-run': 'Good finished series (7+) — dry run',
};

const KIND_TONE: Record<ImportJobKind, Tone> = {
  weekly: 'mint',
  deeper: 'blue',
  resume: 'violet',
  good: 'amber',
  'good-dry-run': 'amberMuted',
};

const KIND_DESCRIPTION: Record<ImportJobKind, string> = {
  weekly:
    'Looks for series that finished in the last 14 days, skips the ones already in your library, checks the rest against the other sources, and adds the verified ones.',
  deeper:
    'Catches finales missed in the past, however old. Each run covers one 180-day window of finale dates and the next run moves 180 days older — first the last six months, then the six months before that, all the way back to 1950, then it starts again from recent. Series already in your library are skipped. Up to 300 new series are checked per run, most popular first — the rest is saved, and Resume continues through it before the next window.',
  resume:
    'Continues exactly where the last paused or stopped import left off, using the saved checkpoint — up to 300 series per run. Nothing already added is added twice.',
  good: 'Finds every finished series rated 7.0 or higher on TMDB with at least 100 votes — ended and canceled, most-voted first, however old it is. Series already in your library are skipped. Up to 300 new series are checked per run; the rest is saved and Resume continues through it. Each series must still be confirmed finished by at least two sources before it is added; anything unsure goes to the review list.',
  'good-dry-run':
    'Preview only: finds every finished series rated 7.0 or higher on TMDB with at least 100 votes and reports how many are already in your library, how many are new, how many would be checked in one run of 300, and how many runs covering all of them would take. Imports nothing, writes nothing, and saves no checkpoint.',
};

const STEPS = [
  { key: 'finding', label: 'Finding' },
  { key: 'checking', label: 'Checking' },
  { key: 'adding', label: 'Adding' },
  { key: 'done', label: 'Done' },
] as const;

function stepIndex(job: ImportJobState | null): number {
  if (!job) {
    return -1;
  }

  if (job.status === 'done') {
    return 3;
  }

  return STEPS.findIndex((step) => step.key === job.step);
}

function Stepper({ job }: { job: ImportJobState | null }) {
  const current = stepIndex(job);
  const stopped = job?.status === 'stopped';
  const paused = job?.status === 'paused';

  return (
    <ol className="flex items-start" aria-label="Import progress steps">
      {STEPS.map((step, index) => {
        const isDone = job?.status === 'done' || index < current;
        const isCurrent = index === current && job?.status !== 'done';
        const circleClasses = isDone
          ? 'bg-emerald-600 text-emerald-950'
          : isCurrent && stopped
            ? 'bg-[#e5a49c] text-[#331512]'
            : isCurrent && paused
              ? 'bg-[#b7a6e8] text-[#1e1533]'
              : isCurrent
                ? step.key === 'adding'
                  ? 'bg-emerald-600 text-emerald-950'
                  : 'bg-[#7db4d8] text-[#0b1c28]'
                : 'bg-zinc-800 text-zinc-500';

        return (
          <li
            key={step.key}
            className="flex flex-1 flex-col items-center last:flex-none"
            aria-current={isCurrent ? 'step' : undefined}
          >
            <div className="flex w-full items-center">
              <span
                aria-hidden="true"
                className={`h-1 flex-1 rounded-full ${
                  index === 0
                    ? 'bg-transparent'
                    : index <= current
                      ? 'bg-emerald-600'
                      : 'bg-zinc-800'
                }`}
              />
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-extrabold transition-colors duration-300 ${circleClasses}`}
              >
                {isDone ? (
                  <svg
                    viewBox="0 0 20 20"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M4 10.5 8 14.5 16 6" />
                  </svg>
                ) : isCurrent && stopped ? (
                  '!'
                ) : isCurrent && paused ? (
                  <svg
                    viewBox="0 0 20 20"
                    className="h-5 w-5"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <rect x="4" y="3" width="4" height="14" rx="1" />
                    <rect x="12" y="3" width="4" height="14" rx="1" />
                  </svg>
                ) : (
                  index + 1
                )}
              </span>
              <span
                aria-hidden="true"
                className={`h-1 flex-1 rounded-full ${
                  index === STEPS.length - 1
                    ? 'bg-transparent'
                    : index < current
                      ? 'bg-emerald-600'
                      : 'bg-zinc-800'
                }`}
              />
            </div>
            <span
              className={`mt-2 text-xs font-bold ${
                isCurrent || isDone ? 'text-zinc-100' : 'text-zinc-500'
              }`}
            >
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Calm completion check: circle + tick draw in once, no glow. */
function CompletionCheck() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <svg
      viewBox="0 0 72 72"
      className={`mx-auto h-20 w-20 transition-[transform,opacity] duration-500 ease-out ${
        mounted ? 'scale-100 opacity-100' : 'scale-75 opacity-0'
      }`}
      fill="none"
      aria-hidden="true"
    >
      <circle
        cx="36"
        cy="36"
        r="32"
        strokeWidth="5"
        className="stroke-emerald-500 transition-[stroke-dashoffset] duration-700 ease-out"
        strokeDasharray="202"
        strokeDashoffset={mounted ? 0 : 202}
        strokeLinecap="round"
        transform="rotate(-90 36 36)"
      />
      <path
        d="M23 37.5 32.5 47 50 27"
        strokeWidth="6"
        className="stroke-emerald-300 transition-[stroke-dashoffset] delay-300 duration-500 ease-out"
        strokeDasharray="42"
        strokeDashoffset={mounted ? 0 : 42}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function progressPercent(job: ImportJobState | null): number {
  if (!job) {
    return 0;
  }

  if (job.status === 'done') {
    return 100;
  }

  const checkedRatio =
    job.totalToCheck > 0 ? job.checked / job.totalToCheck : 0;
  // Detail fetching for every candidate runs before verification, so
  // blend both counters: the bar moves from the first fetch instead of
  // sitting still until checking dispositions start landing.
  const fetchedRatio =
    job.totalToCheck > 0
      ? Math.min(1, (job.fetched ?? 0) / job.totalToCheck)
      : 0;

  switch (job.step) {
    case 'finding':
      return job.status === 'running' ? 12 : 4;
    case 'checking':
      return Math.round(12 + ((fetchedRatio + checkedRatio) / 2) * 58);
    case 'adding': {
      const addedRatio =
        job.totalToCheck > 0
          ? Math.min(1, (job.added + job.review) / job.totalToCheck)
          : 1;
      return Math.round(70 + addedRatio * 28);
    }
  }
}

function centralMessage(job: ImportJobState | null): {
  title: string;
  subtitle: string;
} {
  if (!job) {
    return {
      title: 'Ready when you are',
      subtitle:
        'Pick a check below. Verified finished series are added to your library; anything unsure goes to the review list instead.',
    };
  }

  if (job.status === 'done' && job.kind === 'good-dry-run') {
    const runsNeeded =
      job.newCandidates > 0 ? Math.ceil(job.newCandidates / 300) : 0;
    return {
      title: 'Dry run done — nothing imported',
      subtitle:
        job.newCandidates === 0
          ? 'Every good finished series TMDB returned is already in your library. Nothing new to import.'
          : `${job.newCandidates} new ${job.newCandidates === 1 ? 'candidate' : 'candidates'} found. A real run would check ${job.totalToCheck} first` +
            (job.deferred > 0
              ? `, with ${job.deferred} saved for later runs — ${runsNeeded} ${runsNeeded === 1 ? 'run' : 'runs'} of 300 to cover them all.`
              : '.') +
            ' Start “Good finished series (7+)” when you are ready; added will be at most the new count, because verification rejects some.',
    };
  }

  if (job.status === 'done') {
    // A completed run can still leave saved work behind: series past
    // the 300 limit, and series that could not be checked this time.
    // Say exactly that — what happened, that nothing is lost, and
    // that Resume is the next step — instead of reading as an error.
    const retryQueued = job.retryQueued ?? 0;
    const retryDropped = job.retryDropped ?? 0;
    const saved: string[] = [];

    if (retryQueued > 0) {
      saved.push(
        `${retryQueued} ${retryQueued === 1 ? 'series' : 'series'} could not be checked this time and ${retryQueued === 1 ? 'is' : 'are'} saved for another try`,
      );
    }

    if (job.deferred > 0) {
      saved.push(
        `${job.deferred} more ${job.deferred === 1 ? 'series is' : 'series are'} saved past this run's 300 limit`,
      );
    }

    const backlog =
      saved.length > 0
        ? ` ${saved.join(', and ')}. Nothing is lost — press Resume to continue through them, 300 at a time.`
        : '';
    const dropped =
      retryDropped > 0
        ? ` ${retryDropped} ${retryDropped === 1 ? 'series' : 'series'} kept failing after repeated tries, so ${retryDropped === 1 ? 'it was' : 'they were'} set aside and will be skipped by later imports.`
        : '';
    return {
      title:
        job.added === 1
          ? 'All done — 1 new series added'
          : `All done — ${job.added} new series added`,
      subtitle:
        (job.kind === 'deeper' && job.windowLabel
          ? `This run covered finales from ${job.windowLabel}. The next Deeper run moves 180 days older. `
          : '') +
        (job.review > 0
          ? `${job.review} ${job.review === 1 ? 'series needs' : 'series need'} a human look and ${job.review === 1 ? 'was' : 'were'} sent to the review list.`
          : 'Everything checked out cleanly. Nothing needs review.') +
        backlog +
        dropped,
    };
  }

  if (job.status === 'paused') {
    return {
      title: job.kind === 'good-dry-run' ? 'Dry run paused' : 'Import paused',
      subtitle:
        job.kind === 'good-dry-run'
          ? 'Nothing was imported or saved — a dry run never writes. Run the dry run again for the full preview, or start the real run.'
          : job.remaining > 0
            ? `${job.remaining} ${job.remaining === 1 ? 'series is' : 'series are'} saved exactly where this stopped. Close this and come back any time — Resume continues from there, nothing is rechecked from scratch.`
            : 'Paused safely. Resume continues from the saved checkpoint whenever you are ready.',
    };
  }

  if (job.status === 'stopped') {
    return {
      title: 'Import stopped',
      subtitle:
        job.stoppedReason ??
        'The import stopped before finishing. Resume continues from the saved checkpoint.',
    };
  }

  switch (job.step) {
    case 'finding': {
      const good = job.kind === 'good' || job.kind === 'good-dry-run';
      return {
        title: good
          ? 'Finding good finished series (rated 7+)…'
          : 'Finding recently finished series…',
        subtitle:
          job.found > 0
            ? `${job.found} found so far. Series already in your library will be skipped.`
            : good
              ? 'Asking TMDB for every ended and canceled series rated 7.0 or higher.'
              : 'Asking TMDB what ended or was canceled in the window.',
      };
    }
    case 'checking': {
      const fetching =
        job.totalToCheck > 0 && (job.fetched ?? 0) < job.totalToCheck;
      const backlog =
        job.deferred > 0
          ? ` ${job.deferred} more are saved past this run's 300 limit for later runs.`
          : '';
      return {
        title:
          job.totalToCheck > 0
            ? `Checking series ${Math.min(job.checked + 1, job.totalToCheck)} of ${job.totalToCheck}…`
            : 'Checking the new series…',
        subtitle:
          (fetching
            ? `Fetching details ${job.fetched ?? 0} of ${job.totalToCheck} first — then each series must be confirmed finished by at least two sources before it is added.`
            : 'Each series must be confirmed finished by at least two sources before it is added.') +
          backlog,
      };
    }
    case 'adding':
      return {
        title: 'Adding verified series…',
        subtitle: `${job.added} added so far. Almost there.`,
      };
  }
}

function formatWhen(iso: string | null): string | null {
  if (!iso) {
    return null;
  }

  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
}

function subscribeToNothing(): () => void {
  return () => {};
}

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
}

export function ImportModal({ open, onClose }: ImportModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const isClient = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  const [status, setStatus] = useState<ImportJobStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingKind, setPendingKind] = useState<ImportJobKind | null>(null);
  const [starting, setStarting] = useState(false);
  const [pausing, setPausing] = useState(false);

  const job = status?.job ?? null;
  const running = job?.status === 'running';
  const checkpoint = status?.checkpoint ?? null;

  const refresh = useCallback(async () => {
    try {
      const next = await fetchImportStatus();
      setStatus(next);
      setError((current) =>
        current?.startsWith('Could not load') ? null : current,
      );
    } catch {
      setError(
        (current) => current ?? 'Could not load the import status. Retrying…',
      );
    }
  }, []);

  const handleClose = useCallback(() => {
    setPendingKind(null);
    onClose();
  }, [onClose]);

  // Fetch on open (reload-safe: a running or finished job is picked up
  // from the server) and poll while the modal is open.
  useEffect(() => {
    if (!open) {
      return;
    }

    const initial = setTimeout(() => {
      void refresh();
    }, 0);
    const timer = setInterval(() => {
      void refresh();
    }, 2000);

    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [open, refresh]);

  useEffect(() => {
    if (!open) {
      return;
    }

    panelRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !running) {
        event.preventDefault();
        handleClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, running, handleClose]);

  async function handlePause() {
    setPausing(true);
    setError(null);

    try {
      const next = await pauseImportJob();
      setStatus(next);
    } catch (pauseError) {
      setError(
        pauseError instanceof Error
          ? pauseError.message
          : 'Could not pause the import.',
      );
      void refresh();
    } finally {
      setPausing(false);
    }
  }

  async function handleStart(kind: ImportJobKind) {
    setStarting(true);
    setError(null);

    try {
      const next = await startImportJob(kind);
      setStatus(next);
      setPendingKind(null);
    } catch (startError) {
      setError(
        startError instanceof Error
          ? startError.message
          : 'Could not start the import.',
      );
      setPendingKind(null);
      void refresh();
    } finally {
      setStarting(false);
    }
  }

  if (!isClient || !open) {
    return null;
  }

  const message = centralMessage(job);
  const percent = progressPercent(job);
  const barTone: Tone =
    job?.status === 'stopped'
      ? 'red'
      : job?.status === 'paused'
        ? 'violet'
        : job?.step === 'adding' || job?.status === 'done'
          ? 'mint'
          : 'blue';
  const finishedWhen = formatWhen(job?.finishedAt ?? null);
  const showSummary = job !== null && job.status !== 'running';

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm sm:p-6"
      onClick={() => {
        if (!running) {
          handleClose();
        }
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="my-auto w-full max-w-4xl rounded-[20px] border border-zinc-800 bg-zinc-900 p-5 shadow-2xl outline-none sm:p-8"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id={titleId}
            className="text-lg font-extrabold tracking-tight text-zinc-100 sm:text-xl"
          >
            Import series
          </h2>
          {job ? (
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${CARD_CLASSES[KIND_TONE[job.kind]]}`}
            >
              {KIND_LABEL[job.kind]}
              {running
                ? job.pauseRequested
                  ? ' · pausing…'
                  : ' · running'
                : job.status === 'paused'
                  ? ' · paused'
                  : ''}
            </span>
          ) : null}
        </div>

        <div className="mt-6 px-1 sm:px-10">
          <Stepper job={job} />
        </div>

        <div className="mt-8 text-center" aria-live="polite">
          {job?.status === 'done' ? (
            <div className="mb-4">
              <CompletionCheck />
            </div>
          ) : null}
          <p className="text-2xl font-extrabold leading-tight tracking-tight text-zinc-50 sm:text-4xl">
            {!status && !error ? 'Loading import status…' : message.title}
          </p>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-base">
            {message.subtitle}
          </p>
          {showSummary && finishedWhen ? (
            <p className="mt-2 text-xs font-medium text-zinc-500">
              Last import: {KIND_LABEL[job.kind]} · finished {finishedWhen}
            </p>
          ) : null}
        </div>

        {job ? (
          <div className="mt-8">
            <div
              role="progressbar"
              aria-label="Import progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="h-3 overflow-hidden rounded-full bg-zinc-800"
            >
              <div
                className={`h-full rounded-full transition-[width] duration-700 ease-out ${BAR_CLASSES[barTone]} ${
                  running && job.step === 'finding' ? 'animate-pulse' : ''
                }`}
                style={{ width: `${percent}%` }}
              />
            </div>

            {job.kind === 'good-dry-run' ? (
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <CountCard
                  tone="slate"
                  label="Found"
                  value={String(job.found)}
                />
                <CountCard
                  tone="slate"
                  label="Already known"
                  value={String(job.alreadyKnown)}
                />
                <CountCard
                  tone="amber"
                  label="New candidates"
                  value={String(job.newCandidates)}
                />
                <CountCard
                  tone="blue"
                  label="Would check this run"
                  value={String(job.totalToCheck)}
                />
                <CountCard
                  tone="amberMuted"
                  label="Deferred to later runs"
                  value={String(job.deferred)}
                />
                <CountCard
                  tone="slate"
                  label="Runs of 300 needed"
                  value={String(
                    job.newCandidates > 0
                      ? Math.ceil(job.newCandidates / 300)
                      : 0,
                  )}
                />
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <CountCard
                  tone="slate"
                  label="Found"
                  value={String(job.found)}
                />
                <CountCard
                  tone="slate"
                  label="Already known"
                  value={String(job.alreadyKnown)}
                />
                <CountCard
                  tone="amber"
                  label="New candidates"
                  value={String(job.newCandidates)}
                />
                <CountCard
                  tone="blue"
                  label="Checked"
                  value={
                    job.totalToCheck > 0
                      ? `${job.checked}/${job.totalToCheck}`
                      : String(job.checked)
                  }
                />
                <CountCard
                  tone="mint"
                  label="Added"
                  value={String(job.added)}
                />
                <CountCard
                  tone="violet"
                  label="To review"
                  value={String(job.review)}
                />
                <CountCard
                  tone="amberMuted"
                  label="Deferred past 300"
                  value={String(job.deferred)}
                />
                <CountCard
                  tone={
                    job.status === 'stopped'
                      ? 'red'
                      : job.remaining > 0
                        ? 'amber'
                        : 'slate'
                  }
                  label={job.remaining > 0 ? 'Remaining' : 'Failed'}
                  value={String(job.remaining > 0 ? job.remaining : job.failed)}
                />
              </div>
            )}
          </div>
        ) : null}

        {error ? (
          <p
            role="alert"
            className={`mt-6 rounded-xl px-4 py-3 text-center text-sm font-semibold ${CARD_CLASSES.red}`}
          >
            {error}
          </p>
        ) : null}

        {!running && pendingKind ? (
          <div className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-950/60 p-5 text-center">
            <p className="text-base font-extrabold text-zinc-100">
              Start the {KIND_LABEL[pendingKind].toLowerCase()}?
            </p>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-zinc-400">
              {KIND_DESCRIPTION[pendingKind]}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <FilledButton
                tone={KIND_TONE[pendingKind]}
                disabled={starting}
                onClick={() => void handleStart(pendingKind)}
              >
                {starting
                  ? 'Starting…'
                  : `Yes, start ${KIND_LABEL[pendingKind].toLowerCase()}`}
              </FilledButton>
              <FilledButton
                tone="slate"
                disabled={starting}
                onClick={() => setPendingKind(null)}
              >
                Cancel
              </FilledButton>
            </div>
          </div>
        ) : null}

        {!running && !pendingKind ? (
          <div className="mt-8">
            <p className="text-center text-xs font-bold uppercase tracking-widest text-zinc-500">
              {job ? 'Run another import' : 'Choose an import'}
            </p>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
              <FilledButton
                tone="mint"
                className="flex-col !items-start px-4 py-3.5 text-left"
                onClick={() => setPendingKind('weekly')}
              >
                <span className="text-base font-extrabold">Weekly check</span>
                <span className="text-xs font-semibold opacity-80">
                  Finales from the last 14 days
                </span>
              </FilledButton>
              <FilledButton
                tone="blue"
                className="flex-col !items-start px-4 py-3.5 text-left"
                onClick={() => setPendingKind('deeper')}
              >
                <span className="text-base font-extrabold">Deeper search</span>
                <span className="text-xs font-semibold opacity-80">
                  180 days older each run, back to 1950 · up to 300 per run
                </span>
              </FilledButton>
              <FilledButton
                tone="violet"
                className="flex-col !items-start px-4 py-3.5 text-left"
                disabled={!checkpoint?.exists}
                onClick={() => setPendingKind('resume')}
              >
                <span className="text-base font-extrabold">Resume</span>
                <span className="text-xs font-semibold opacity-80">
                  {checkpoint?.exists
                    ? `${checkpoint.remaining} series saved to continue`
                    : 'Nothing saved to resume'}
                </span>
              </FilledButton>
              <FilledButton
                tone="amber"
                className="flex-col !items-start px-4 py-3.5 text-left sm:col-span-2"
                onClick={() => setPendingKind('good')}
              >
                <span className="text-base font-extrabold">
                  Good finished series (7+)
                </span>
                <span className="text-xs font-semibold opacity-80">
                  Every ended/canceled series rated 7.0+ · up to 300 new per
                  run, rest saved for Resume
                </span>
              </FilledButton>
              <FilledButton
                tone="amberMuted"
                className="flex-col !items-start px-4 py-3.5 text-left"
                onClick={() => setPendingKind('good-dry-run')}
              >
                <span className="text-base font-extrabold">Dry run first</span>
                <span className="text-xs font-semibold opacity-80">
                  Preview the 7+ sweep — imports nothing
                </span>
              </FilledButton>
            </div>
          </div>
        ) : null}

        <div className="mt-8 flex flex-col items-center gap-2 border-t border-zinc-800 pt-5">
          <div className="flex flex-wrap justify-center gap-2.5">
            {running ? (
              <FilledButton
                tone="violet"
                className="min-w-40"
                disabled={pausing || job.pauseRequested}
                onClick={() => void handlePause()}
              >
                {pausing || job.pauseRequested ? 'Pausing…' : 'Pause'}
              </FilledButton>
            ) : null}
            <FilledButton
              tone="slate"
              className="min-w-40"
              disabled={running}
              onClick={handleClose}
            >
              Close
            </FilledButton>
          </div>
          {running ? (
            <p className="text-center text-xs font-medium text-zinc-500">
              {job.pauseRequested
                ? 'Stopping at the next safe point and saving progress — Close unlocks in a few seconds.'
                : 'Pause any time: progress is saved and Resume continues later. Close unlocks once paused or finished.'}
            </p>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
