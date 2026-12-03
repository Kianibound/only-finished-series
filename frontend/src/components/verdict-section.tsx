'use client';

import { useEffect, useState } from 'react';
import { ConfirmModal } from '@/components/confirm-modal';
import { ApiError } from '@/lib/api-client';
import { useCurrentUser } from '@/lib/use-current-user';
import {
  deleteVerdict,
  fetchMyVerdict,
  fetchVerdictStats,
  putVerdict,
  type VerdictStatsResponse,
} from '@/lib/verdict-api';
import { useWatchedState } from '@/lib/watched-state';

interface VerdictSectionProps {
  tmdbId: number;
}

const SCORES = Array.from({ length: 10 }, (_, index) => index + 1);
const COMMUNITY_MIN_SCORES = 10;

export function VerdictSection({ tmdbId }: VerdictSectionProps) {
  const { user } = useCurrentUser();
  const { isWatched } = useWatchedState(user?.id ?? null);
  const watched = user ? isWatched(tmdbId) : false;
  const [stats, setStats] = useState<VerdictStatsResponse | null>(null);
  const [myScore, setMyScore] = useState<number | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingScore, setPendingScore] = useState<number | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [recorded, setRecorded] = useState(false);

  useEffect(() => {
    let cancelled = false;

    fetchVerdictStats(tmdbId)
      .then((next) => {
        if (!cancelled) {
          setStats(next);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStats(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [tmdbId, watched]);

  useEffect(() => {
    if (!user || !watched) {
      return;
    }

    let cancelled = false;

    fetchMyVerdict(tmdbId)
      .then((next) => {
        if (!cancelled) {
          setMyScore(next.score);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMyScore(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [tmdbId, user, watched]);

  async function refreshStats(): Promise<void> {
    try {
      setStats(await fetchVerdictStats(tmdbId));
    } catch {
      // Keep the previous community numbers.
    }
  }

  async function saveScore(value: number): Promise<void> {
    setBusy(true);
    setError(null);

    try {
      const result = await putVerdict(tmdbId, value);
      setMyScore(result.score);
      setPendingScore(null);
      setRecorded(true);
      window.setTimeout(() => setRecorded(false), 1600);
      await refreshStats();
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 403) {
        setError('Mark the series as watched before scoring it.');
      } else {
        setError('Could not save your score. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  function handleSelect(score: number): void {
    if (busy || myScore === undefined || myScore === score) {
      return;
    }

    if (myScore !== null) {
      setPendingScore(score);
      return;
    }

    void saveScore(score);
  }

  async function removeScore(): Promise<void> {
    setBusy(true);
    setError(null);

    try {
      await deleteVerdict(tmdbId);
      setMyScore(null);
      setDeleteOpen(false);
      await refreshStats();
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 404) {
        setMyScore(null);
        setDeleteOpen(false);
        await refreshStats();
      } else {
        setError('Could not delete your score. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  const showAverage =
    stats !== null &&
    stats.count >= COMMUNITY_MIN_SCORES &&
    stats.average !== null;

  const communityLabel =
    stats === null
      ? 'Loading community verdict…'
      : showAverage
        ? `Viewer verdict: ${stats.average?.toFixed(1) ?? '—'} / 10 · ${stats.count.toLocaleString('en-US')} scores`
        : `Not enough scores yet · ${stats.count.toLocaleString('en-US')} ${stats.count === 1 ? 'score' : 'scores'}`;

  return (
    <section
      id="verdict"
      aria-labelledby="verdict-heading"
      className="mt-8 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="verdict-heading" className="text-lg font-semibold">
          Worth watching?
        </h2>
        <span
          className={
            showAverage
              ? 'text-sm font-semibold text-emerald-300'
              : 'text-xs text-zinc-500'
          }
        >
          {communityLabel}
        </span>
      </div>

      {!user ? (
        <p className="mt-2 text-sm text-zinc-500">
          Log in and mark the series watched to add your score.
        </p>
      ) : !watched ? (
        <p className="mt-2 text-sm text-zinc-500">
          Mark the series as watched to add your score.
        </p>
      ) : (
        <div className="mt-3">
          <p className="text-xs text-zinc-500">
            Your score rates the whole series.
          </p>

          <div
            className="mt-2 flex flex-wrap gap-1.5"
            role="group"
            aria-label="Your score from 1 to 10"
          >
            {SCORES.map((score) => {
              const selected = myScore === score;

              return (
                <button
                  key={score}
                  type="button"
                  onClick={() => handleSelect(score)}
                  disabled={busy || myScore === undefined}
                  aria-pressed={selected}
                  aria-label={`${score} out of 10`}
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border text-sm font-semibold transition disabled:cursor-wait disabled:opacity-60 ${
                    selected
                      ? 'border-amber-400 bg-amber-500 text-zinc-950'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-amber-400 hover:text-amber-300'
                  }`}
                >
                  {score}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-zinc-400">
              Your score:{' '}
              <span className="font-semibold text-amber-300">
                {myScore === undefined
                  ? '…'
                  : myScore === null
                    ? 'Not scored yet'
                    : `${myScore} / 10`}
              </span>
            </p>
            {myScore !== null && myScore !== undefined ? (
              <button
                type="button"
                onClick={() => setDeleteOpen(true)}
                disabled={busy}
                className="text-xs text-zinc-500 transition hover:text-red-300 disabled:opacity-50"
              >
                Delete score
              </button>
            ) : null}
          </div>

          {error ? (
            <p className="mt-2 text-xs text-red-300" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      )}

      {recorded ? (
        <div
          className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center px-4"
          role="status"
          aria-live="polite"
        >
          <div className="flex flex-col items-center rounded-2xl border border-emerald-700/60 bg-zinc-950/90 px-8 py-6 text-center shadow-2xl">
            <span className="verdict-pop inline-flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg shadow-emerald-950/60">
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="h-8 w-8"
                fill="none"
                stroke="currentColor"
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m5 12.5 4.5 4.5L19 7" />
              </svg>
            </span>
            <p className="verdict-rise mt-4 text-lg font-semibold text-zinc-100">
              Your score was recorded
            </p>
          </div>
        </div>
      ) : null}

      <ConfirmModal
        open={pendingScore !== null}
        title="Change your score?"
        message="Are you sure you want to change your previous score?"
        confirmLabel="Change score"
        tone="primary"
        busy={busy}
        onConfirm={() => {
          if (pendingScore !== null) {
            void saveScore(pendingScore);
          }
        }}
        onCancel={() => setPendingScore(null)}
      />

      <ConfirmModal
        open={deleteOpen}
        title="Delete your score?"
        message="Remove your score for this series?"
        confirmLabel="Delete score"
        busy={busy}
        onConfirm={() => void removeScore()}
        onCancel={() => setDeleteOpen(false)}
      />
    </section>
  );
}
