export interface PuzzleSeriesSummary {
  tmdbId: number;
  title: string;
  originalTitle: string;
  posterPath: string | null;
  firstAirYear: number | null;
  type: string;
  voteAverage: number;
}

export interface PuzzleGuessLogEntry {
  tmdbId: number;
  title: string;
  correct: boolean;
}

export interface PuzzleAttemptState {
  turnsUsed: number;
  turnsLeft: number;
  hintsOpened: number;
  solved: boolean;
  points: number;
  finished: boolean;
  guessLog: PuzzleGuessLogEntry[];
}

export interface CurrentPuzzleResponse {
  puzzle: {
    id: number;
    number: number;
    publishAt: string;
    closesAt: string;
    open: boolean;
    totalHints: number;
    clues: string[];
  };
  attempt: PuzzleAttemptState | null;
  answer: PuzzleSeriesSummary | null;
}

export interface GuessPuzzleResponse {
  correct: boolean;
  turnsUsed: number;
  turnsLeft: number;
  points: number | null;
  finished: boolean;
  /** The clue revealed by this wrong guess, or null if none was revealed. */
  clue: string | null;
  hintsOpened: number;
  answer: PuzzleSeriesSummary | null;
}

export interface SkipHintResponse {
  clue: string;
  hintsOpened: number;
  turnsUsed: number;
  turnsLeft: number;
  finished: boolean;
}

export interface PuzzleStatsResponse {
  totalPoints: number;
  played: number;
  won: number;
  lost: number;
  currentStreak: number;
  bestStreak: number;
}
