'use client';

import { useEffect, useLayoutEffect, useState } from 'react';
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
  /**
   * Reports whether the widget actually renders, so the home page can keep
   * its one-by-one section tone alternation strict when the widget is
   * hidden (guest, or no goal target set).
   */
  onVisibilityChange?: (visible: boolean) => void;
}

export function HomeWatchGoalWidget({
  className = '',
  onVisibilityChange,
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

  const visible = Boolean(user && goal && goal.target !== null);

  // Layout effect: report before paint so section tones flip in the same
  // frame the widget appears or disappears.
  useLayoutEffect(() => {
    onVisibilityChange?.(visible);
  }, [onVisibilityChange, visible]);

  if (!user || !goal || goal.target === null) {
    return null;
  }

  const remaining = Math.max(0, goal.target - goal.progress);

  return (
    <Link
      href="/profile?tab=overview"
      className={`block rounded-[22px] border border-emerald-400/30 bg-gradient-to-r from-emerald-400/[0.16] via-[rgba(22,27,26,0.62)] to-[rgba(22,27,26,0.62)] p-5 backdrop-blur-[10px] transition hover:-translate-y-0.5 hover:border-emerald-300/60 ${className}`}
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
        className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"
        role="progressbar"
        aria-label={`${goal.year} watching challenge progress`}
        aria-valuemin={0}
        aria-valuemax={goal.target}
        aria-valuenow={Math.min(goal.progress, goal.target)}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            goal.completed
              ? 'bg-gradient-to-r from-amber-500 to-amber-300'
              : 'bg-gradient-to-r from-emerald-600 to-emerald-300'
          }`}
          style={{ width: `${Math.min(100, goal.percent)}%` }}
        />
      </div>
    </Link>
  );
}
