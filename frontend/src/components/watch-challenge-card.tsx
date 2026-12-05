'use client';

import { useEffect, useState } from 'react';
import {
  clearWatchGoal,
  fetchWatchGoal,
  fetchWatchGoalHistory,
  setWatchGoal as putWatchGoal,
  WATCH_GOAL_CHANGED_EVENT,
  type WatchGoalHistoryItem,
  type WatchGoalProgress,
} from '@/lib/watch-goal-api';

interface WatchChallengeCardProps {
  watchedTotal: number;
}

const TEHRAN_OFFSET_MS = 3.5 * 60 * 60 * 1000;

let lastSeenGoal: WatchGoalProgress | null = null;

function emitGoalChanged(): void {
  window.dispatchEvent(new Event(WATCH_GOAL_CHANGED_EVENT));
}

function clampTarget(value: number): number {
  return Math.min(500, Math.max(1, Math.round(value)));
}

function paceText(goal: WatchGoalProgress): string {
  if (goal.completed) {
    return 'Goal reached — great year!';
  }

  const target = goal.target ?? 0;
  const remaining = Math.max(0, target - goal.progress);
  const tehranNow = new Date(Date.now() + TEHRAN_OFFSET_MS);
  const elapsedMonths =
    tehranNow.getUTCMonth() + (tehranNow.getUTCDate() - 1) / 30;
  const expected = (target * elapsedMonths) / 12;
  const ahead = goal.progress > 0 && goal.progress >= expected;

  return `${remaining} to go · ends Dec 31, ${goal.year}${
    ahead ? ' · ahead of pace' : ''
  }`;
}

export function WatchChallengeCard({ watchedTotal }: WatchChallengeCardProps) {
  const [goal, setGoal] = useState<WatchGoalProgress | null>(null);
  const [history, setHistory] = useState<WatchGoalHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(24);
  const [busy, setBusy] = useState(false);
  const [celebrate, setCelebrate] = useState(false);

  useEffect(() => {
    let cancelled = false;

    Promise.all([fetchWatchGoal(), fetchWatchGoalHistory()])
      .then(([next, nextHistory]) => {
        if (cancelled) {
          return;
        }

        const previous = lastSeenGoal;

        if (
          previous &&
          previous.year === next.year &&
          previous.target !== null &&
          next.target !== null &&
          previous.target === next.target &&
          previous.progress < previous.target &&
          next.progress >= next.target
        ) {
          setCelebrate(true);
          window.setTimeout(() => setCelebrate(false), 2400);
        }

        lastSeenGoal = next;
        setGoal(next);
        setHistory(nextHistory);
        setError(null);
        emitGoalChanged();
      })
      .catch(() => {
        if (!cancelled) {
          setError('Could not load your watching challenge.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [watchedTotal]);

  function openEditor(target: number): void {
    setDraft(clampTarget(target));
    setEditing(true);
  }

  async function applyGoal(): Promise<void> {
    setBusy(true);
    setError(null);

    try {
      const next = await putWatchGoal(clampTarget(draft));
      lastSeenGoal = next;
      setGoal(next);
      setEditing(false);
      emitGoalChanged();

      const nextHistory = await fetchWatchGoalHistory().catch(() => null);
      if (nextHistory) {
        setHistory(nextHistory);
      }
    } catch {
      setError('Could not save your goal. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function removeGoal(): Promise<void> {
    setBusy(true);
    setError(null);

    try {
      await clearWatchGoal();

      const next: WatchGoalProgress = {
        year: goal?.year ?? new Date().getFullYear(),
        target: null,
        progress: goal?.progress ?? 0,
        percent: 0,
        completed: false,
      };
      lastSeenGoal = next;
      setGoal(next);
      setEditing(false);
      emitGoalChanged();

      const nextHistory = await fetchWatchGoalHistory().catch(() => null);
      if (nextHistory) {
        setHistory(nextHistory);
      }
    } catch {
      setError('Could not clear your goal. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 text-sm text-zinc-400">
        Loading your watching challenge…
      </section>
    );
  }

  if (!goal) {
    return null;
  }

  const pastYears = history.filter((item) => item.year !== goal.year);
  const pastYearsList =
    pastYears.length > 0 ? (
      <details className="mt-3">
        <summary className="cursor-pointer text-xs text-zinc-500">
          Past years
        </summary>
        <ul className="mt-2 space-y-1 text-xs text-zinc-500">
          {pastYears.map((item) => (
            <li key={item.year}>
              {item.year} · {item.progress} of {item.target}
              {item.completed ? ' · completed' : ''}
            </li>
          ))}
        </ul>
      </details>
    ) : null;
  const editor = (
    <div className="mt-3 rounded-xl border border-zinc-700/70 bg-zinc-950/50 p-4">
      <div className="flex items-center justify-between gap-3">
        <label
          htmlFor="watch-goal-target"
          className="text-xs font-medium text-zinc-400"
        >
          Goal: <span className="font-bold text-amber-300">{draft}</span> series
        </label>
        <input
          id="watch-goal-target"
          type="number"
          min={1}
          max={500}
          value={draft}
          onChange={(event) =>
            setDraft(clampTarget(Number(event.target.value) || 1))
          }
          className="w-20 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-right text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
        />
      </div>
      <input
        type="range"
        min={1}
        max={150}
        step={1}
        value={Math.min(150, draft)}
        onChange={(event) => setDraft(Number(event.target.value))}
        aria-label="Goal target slider"
        className="mt-3 w-full accent-emerald-500"
      />
      <div className="mt-3 flex justify-end gap-2">
        <button
          type="button"
          onClick={() => setEditing(false)}
          disabled={busy}
          className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-500 disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void applyGoal()}
          disabled={busy}
          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-wait disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Set goal'}
        </button>
      </div>
    </div>
  );

  if (goal.target === null) {
    return (
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-zinc-400">
            Set a {goal.year} watching challenge — pick a number and track your
            year.
          </p>
          <button
            type="button"
            onClick={() => openEditor(24)}
            className="rounded-lg border border-emerald-700/60 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:border-emerald-500 hover:text-emerald-200"
          >
            Set a goal
          </button>
        </div>
        {editing ? editor : null}
        {error ? (
          <p className="mt-3 text-xs text-amber-200/80" role="status">
            {error}
          </p>
        ) : null}
        {pastYearsList}
      </section>
    );
  }

  return (
    <section
      className="rounded-2xl border border-emerald-800/60 bg-gradient-to-br from-emerald-950/70 via-zinc-900 to-zinc-900 p-5"
      aria-labelledby="watch-challenge-heading"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="watch-challenge-heading"
          className="text-xs font-medium uppercase tracking-wide text-emerald-400"
        >
          {goal.year} watching challenge
        </h2>
        <span className="text-xs font-medium text-zinc-500">
          {goal.percent}%
        </span>
      </div>

      <p className="mt-2 text-2xl font-bold tracking-tight text-zinc-100">
        {goal.progress.toLocaleString('en-US')}{' '}
        <span className="text-zinc-500">/ {goal.target}</span>
        <span className="ml-2 text-sm font-medium text-zinc-400">
          series finished
        </span>
      </p>

      <div
        className="mt-3 h-2.5 overflow-hidden rounded-full bg-zinc-800"
        role="progressbar"
        aria-label={`${goal.year} watching challenge progress`}
        aria-valuemin={0}
        aria-valuemax={goal.target}
        aria-valuenow={Math.min(goal.progress, goal.target)}
      >
        <div
          className={`h-full rounded-full transition-all ${
            goal.completed ? 'bg-amber-400' : 'bg-emerald-500'
          }`}
          style={{ width: `${Math.min(100, goal.percent)}%` }}
        />
      </div>

      <p className="mt-2 text-sm text-zinc-400">
        {celebrate ? (
          <span
            className="celeb-pop mr-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white"
            aria-hidden="true"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </span>
        ) : null}
        <span aria-live="polite">{paceText(goal)}</span>
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {goal.completed ? (
          <button
            type="button"
            onClick={() => openEditor((goal.target ?? 0) + 6)}
            className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            Set a new, higher goal
          </button>
        ) : (
          <button
            type="button"
            onClick={() => openEditor(goal.target ?? 24)}
            className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            Change goal
          </button>
        )}
        <button
          type="button"
          onClick={() => void removeGoal()}
          disabled={busy}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Clear goal
        </button>
      </div>

      {editing ? editor : null}

      {error ? (
        <p className="mt-3 text-xs text-amber-200/80" role="status">
          {error}
        </p>
      ) : null}

      {pastYearsList}
    </section>
  );
}
