'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  fetchWatchGoal,
  WATCH_GOAL_CHANGED_EVENT,
  type WatchGoalProgress,
} from '@/lib/watch-goal-api';
import { useCurrentUser } from '@/lib/use-current-user';
import { useWatchedState } from '@/lib/watched-state';
import { MutedText } from '@/components/ui';

interface HomeWatchGoalWidgetProps {
  className?: string;
}

export function HomeWatchGoalWidget({
  className = '',
}: HomeWatchGoalWidgetProps) {
  const { user, loading: authLoading } = useCurrentUser();
  const { total } = useWatchedState(user?.id ?? null);
  const [goal, setGoal] = useState<WatchGoalProgress | null>(null);

  useEffect(() => {
    if (authLoading || !user) {
      return;
    }

    let cancelled = false;

    const load = () => {
      fetchWatchGoal()
        .then((result) => {
          if (!cancelled) {
            setGoal(result);
          }
        })
        .catch(() => {});
    };

    load();
    window.addEventListener(WATCH_GOAL_CHANGED_EVENT, load);

    return () => {
      cancelled = true;
      window.removeEventListener(WATCH_GOAL_CHANGED_EVENT, load);
    };
  }, [authLoading, total, user]);

  if (!user || !goal || goal.target === null) {
    return null;
  }

  const remaining = Math.max(0, goal.target - goal.progress);

  return (
    <Link
      href="/profile?tab=overview"
      className={`block rounded-2xl border border-emerald-800/50 bg-gradient-to-r from-emerald-950/50 via-zinc-900 to-zinc-900 p-4 transition hover:border-emerald-600/70 ${className}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-emerald-400">
          {goal.year} watching challenge
        </p>
        <MutedText size="xs" as="span">
          {goal.percent}%
        </MutedText>
      </div>
      <p className="mt-1 text-lg font-bold text-zinc-100">
        {goal.progress.toLocaleString('en-US')}{' '}
        <span className="text-zinc-400">/ {goal.target}</span>
        <span className="ml-2 text-xs font-medium text-zinc-400">
          {goal.completed
            ? 'goal reached'
            : `${remaining.toLocaleString('en-US')} to go`}
        </span>
      </p>
      <div
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-800"
        role="progressbar"
        aria-label={`${goal.year} watching challenge progress`}
        aria-valuemin={0}
        aria-valuemax={goal.target}
        aria-valuenow={Math.min(goal.progress, goal.target)}
      >
        <div
          className={`h-full rounded-full ${
            goal.completed ? 'bg-amber-400' : 'bg-emerald-500'
          }`}
          style={{ width: `${Math.min(100, goal.percent)}%` }}
        />
      </div>
    </Link>
  );
}
