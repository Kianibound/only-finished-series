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
