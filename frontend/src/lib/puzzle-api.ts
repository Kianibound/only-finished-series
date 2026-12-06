import { apiFetch } from './api-client';

export interface PuzzleSeriesSummary {
  tmdbId: number;
  title: string;
  originalTitle: string;
  posterPath: string | null;
  firstAirYear?: number | null;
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

function identityQuery(guestToken?: string | null): string {
  return guestToken ? `?guestToken=${encodeURIComponent(guestToken)}` : '';
}

export function fetchCurrentPuzzle(
  guestToken?: string | null,
): Promise<CurrentPuzzleResponse> {
  return apiFetch<CurrentPuzzleResponse>(
    `/puzzles/current${identityQuery(guestToken)}`,
  );
}

export function fetchPuzzleStats(): Promise<PuzzleStatsResponse> {
  return apiFetch<PuzzleStatsResponse>('/puzzles/me/stats');
}

export function suggestPuzzle(
  puzzleId: number,
  query: string,
  guestToken?: string | null,
): Promise<{ items: PuzzleSeriesSummary[] }> {
  const params = new URLSearchParams({ q: query });

  if (guestToken) {
    params.set('guestToken', guestToken);
  }

  return apiFetch<{ items: PuzzleSeriesSummary[] }>(
    `/puzzles/${puzzleId}/suggest?${params.toString()}`,
  );
}

export function guessPuzzle(
  puzzleId: number,
  guess: { seriesId?: number; title?: string },
  guestToken?: string | null,
): Promise<GuessPuzzleResponse> {
  return apiFetch<GuessPuzzleResponse>(
    `/puzzles/${puzzleId}/guess${identityQuery(guestToken)}`,
    {
      method: 'POST',
      body: JSON.stringify(guess),
    },
  );
}

export function skipHint(
  puzzleId: number,
  guestToken?: string | null,
): Promise<SkipHintResponse> {
  return apiFetch<SkipHintResponse>(
    `/puzzles/${puzzleId}/skip${identityQuery(guestToken)}`,
    { method: 'POST' },
  );
}

export function recordPuzzleShare(
  puzzleId: number,
  network: string,
): Promise<{ recorded: boolean }> {
  return apiFetch<{ recorded: boolean }>(`/puzzles/${puzzleId}/share`, {
    method: 'POST',
    body: JSON.stringify({ network }),
  });
}
