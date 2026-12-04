import { apiFetch } from './api-client';

export const WATCH_GOAL_CHANGED_EVENT = 'watch-goal-changed';

export interface WatchGoalProgress {
  year: number;
  target: number | null;
  progress: number;
  percent: number;
  completed: boolean;
}

export interface WatchGoalHistoryItem {
  year: number;
  target: number;
  progress: number;
  completed: boolean;
}

export function fetchWatchGoal(): Promise<WatchGoalProgress> {
  return apiFetch<WatchGoalProgress>('/users/me/watch-goal');
}

export function setWatchGoal(target: number): Promise<WatchGoalProgress> {
  return apiFetch<WatchGoalProgress>('/users/me/watch-goal', {
    method: 'PUT',
    body: JSON.stringify({ target }),
  });
}

export function clearWatchGoal(): Promise<{ cleared: boolean }> {
  return apiFetch<{ cleared: boolean }>('/users/me/watch-goal', {
    method: 'DELETE',
  });
}

export function fetchWatchGoalHistory(): Promise<WatchGoalHistoryItem[]> {
  return apiFetch<WatchGoalHistoryItem[]>('/users/me/watch-goals');
}
