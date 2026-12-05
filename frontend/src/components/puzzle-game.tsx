'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useCurrentUser } from '@/lib/use-current-user';
import { getGuestToken } from '@/lib/guest-token';
import {
  fetchCurrentPuzzle,
  fetchPuzzleStats,
  guessPuzzle,
  skipHint,
  suggestPuzzle,
  type CurrentPuzzleResponse,
  type GuessPuzzleResponse,
  type PuzzleSeriesSummary,
  type PuzzleStatsResponse,
} from '@/lib/puzzle-api';
import { TMDB_POSTER_BASE } from '@/lib/series-api';
import { buildSeriesSlugFromSeries } from '@/lib/series-slug';
import { WatchedButton } from '@/components/watched-button';
import { WatchlistButton } from '@/components/watchlist-button';
import { PuzzleCelebration } from '@/components/puzzle-celebration';
import { PENDING_SHARE_KEY, type PendingShare } from '@/lib/puzzle-share';
import { fetchWatchedStats } from '@/lib/watched-api';

interface PuzzleGameProps {
  onSolved?: (result: GuessPuzzleResponse) => void;
  onFinished?: () => void;
  className?: string;
  openCelebration?: boolean;
}

const POINTS_BY_TURN = [100, 80, 60, 40, 20] as const;
/** Value of the turn the final hint consumes (ticket 84). */
const POINTS_LOST_WHEN_EXHAUSTED = POINTS_BY_TURN[3];
const DEFAULT_TOTAL_HINTS = 4;

function weekRange(publishAt: string, closesAt: string): string {
  const format = (value: string) =>
    new Date(value).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });

  return `${format(publishAt)} – ${format(closesAt)}`;
}

export function PuzzleGame({
  onSolved,
  onFinished,
  className = '',
  openCelebration = false,
}: PuzzleGameProps) {
  const router = useRouter();
  const { user, loading: authLoading } = useCurrentUser();
  const [guestToken] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : getGuestToken(),
  );
  const [data, setData] = useState<CurrentPuzzleResponse | null>(null);
  const [stats, setStats] = useState<PuzzleStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PuzzleSeriesSummary[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [selected, setSelected] = useState<PuzzleSeriesSummary | null>(null);
  const [showMiss, setShowMiss] = useState(false);
  const [missedHint, setMissedHint] = useState<number | null>(null);
  const [celebrationOpen, setCelebrationOpen] = useState(false);
  const [resultOpen, setResultOpen] = useState(false);
  const [reopenedShare, setReopenedShare] = useState<PendingShare | null>(null);
  const [watchedHours, setWatchedHours] = useState<number | null>(null);
  const requestToken = useRef(0);

  useEffect(() => {
    if (authLoading) {
      return;
    }

    if (!user && guestToken === null) {
      return;
    }

    let cancelled = false;

    fetchCurrentPuzzle(user ? null : guestToken)
      .then((result) => {
        if (cancelled) {
          return;
        }

        setData(result);

        if (user) {
          try {
            const raw = window.sessionStorage.getItem(PENDING_SHARE_KEY);

            if (raw) {
              window.sessionStorage.removeItem(PENDING_SHARE_KEY);

              if (result.attempt?.finished) {
                setCelebrationOpen(true);
              } else {
                const pending = JSON.parse(raw) as Partial<PendingShare>;

                if (
                  typeof pending.puzzleId === 'number' &&
                  typeof pending.puzzleNumber === 'number' &&
                  typeof pending.points === 'number'
                ) {
                  setReopenedShare({
                    network: pending.network ?? 'x',
                    puzzleId: pending.puzzleId,
                    puzzleNumber: pending.puzzleNumber,
                    points: pending.points,
                  });
                  setCelebrationOpen(true);
                }
              }
            }
          } catch {
            // Ignore storage failures.
          }
        }

        if (openCelebration && result.attempt?.finished) {
          setCelebrationOpen(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Could not load this week’s puzzle. Please try again.');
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
  }, [authLoading, guestToken, openCelebration, user]);

  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;

    fetchPuzzleStats()
      .then((result) => {
        if (!cancelled) {
          setStats(result);
        }
      })
      .catch(() => {});

    fetchWatchedStats()
      .then((result) => {
        if (!cancelled) {
          setWatchedHours(Math.round(result.totalMinutes / 60));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (!data || query.trim().length < 2) {
      return;
    }

    const token = requestToken.current + 1;
    requestToken.current = token;

    const timer = window.setTimeout(() => {
      suggestPuzzle(data.puzzle.id, query.trim(), user ? null : guestToken)
        .then((result) => {
          if (requestToken.current !== token) {
            return;
          }

          setSuggestions(result.items);
          setActiveIndex(-1);
          setOpen(result.items.length > 0);
        })
        .catch(() => {
          if (requestToken.current === token) {
            setSuggestions([]);
            setOpen(false);
          }
        });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [data, guestToken, query, user]);

  async function refresh(): Promise<void> {
    try {
      setData(await fetchCurrentPuzzle(user ? null : guestToken));
    } catch {
      // Keep the current view.
    }

    if (user) {
      try {
        setStats(await fetchPuzzleStats());
      } catch {
        // Keep the current stats.
      }
    }
  }

  async function handleSkip(): Promise<void> {
    if (!data || busy) {
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const result = await skipHint(data.puzzle.id, user ? null : guestToken);
      setMissedHint(null);
      setData((current) => {
        if (!current) {
          return current;
        }

        return {
          ...current,
          puzzle: {
            ...current.puzzle,
            clues: [...current.puzzle.clues, result.clue],
          },
          attempt: current.attempt
            ? {
                ...current.attempt,
                turnsUsed: result.turnsUsed,
                turnsLeft: result.turnsLeft,
                hintsOpened: result.hintsOpened,
                finished: result.finished,
              }
            : {
                turnsUsed: result.turnsUsed,
                turnsLeft: result.turnsLeft,
                hintsOpened: result.hintsOpened,
                solved: false,
                points: 0,
                finished: result.finished,
                guessLog: [],
              },
        };
      });

      if (result.finished) {
        onFinished?.();
        setResultOpen(true);
        await refresh();
      }
    } catch {
      setError('Could not open that hint. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGuess(): Promise<void> {
    if (!data || busy) {
      return;
    }

    const typed = query.trim();
    const guess = selected
      ? { seriesId: selected.tmdbId }
      : typed
        ? { title: typed }
        : null;

    if (!guess) {
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const result = await guessPuzzle(
        data.puzzle.id,
        guess,
        user ? null : guestToken,
      );
      const guessed = selected ?? {
        tmdbId: 0,
        title: typed,
        originalTitle: typed,
        posterPath: null,
        type: 'SERIES',
        voteAverage: 0,
      };

      setData((current) => {
        if (!current) {
          return current;
        }

        const logEntry = {
          tmdbId: guessed.tmdbId,
          title: guessed.title,
          correct: result.correct,
        };

        return {
          ...current,
          answer: result.answer ?? current.answer,
          attempt: current.attempt
            ? {
                ...current.attempt,
                turnsUsed: result.turnsUsed,
                turnsLeft: result.turnsLeft,
                solved: result.correct ? true : current.attempt.solved,
                points: result.points ?? current.attempt.points,
                finished: result.finished,
                guessLog: [...current.attempt.guessLog, logEntry],
              }
            : {
                turnsUsed: result.turnsUsed,
                turnsLeft: result.turnsLeft,
                hintsOpened: 0,
                solved: result.correct,
                points: result.points ?? 0,
                finished: result.finished,
                guessLog: [logEntry],
              },
        };
      });

      setSelected(null);
      setQuery('');
      setSuggestions([]);
      setOpen(false);

      if (result.correct) {
        setMissedHint(null);
        onSolved?.(result);
        if (result.finished) {
          onFinished?.();
        }
        await refresh();
        setCelebrationOpen(true);
      } else {
        setShowMiss(true);
        window.setTimeout(() => setShowMiss(false), 1000);
        setMissedHint(
          data.attempt && data.attempt.hintsOpened > 0
            ? data.attempt.hintsOpened - 1
            : null,
        );

        if (result.finished) {
          onFinished?.();
          setResultOpen(true);
          await refresh();
        }
      }
    } catch {
      setError('Could not submit that guess. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (loading || authLoading) {
    return (
      <div
        className={`animate-pulse rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 ${className}`}
      >
        <div className="h-4 w-32 rounded bg-zinc-800" />
        <div className="mt-4 h-8 w-56 rounded bg-zinc-800" />
        <div className="mt-6 space-y-3">
          <div className="h-14 rounded-xl bg-zinc-800" />
          <div className="h-14 rounded-xl bg-zinc-800" />
          <div className="h-14 rounded-xl bg-zinc-800" />
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div
        className={`rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 text-center ${className}`}
      >
        <p className="text-sm text-zinc-400">
          {error ?? 'The puzzle is unavailable right now.'}
        </p>
      </div>
    );
  }

  const attempt = data.attempt;
  const totalHints = data.puzzle.totalHints ?? DEFAULT_TOTAL_HINTS;
  const finished = attempt?.finished ?? false;
  const solved = attempt?.solved ?? false;
  const turnsLeft = attempt?.turnsLeft ?? 5;
  const hintsOpened = attempt?.hintsOpened ?? 0;
  const answer = data.answer;
  const answerSlug = answer
    ? buildSeriesSlugFromSeries(
        answer.originalTitle,
        answer.title,
        answer.tmdbId,
      )
    : null;

  return (
    <div
      className={`rounded-2xl border border-amber-900/30 bg-gradient-to-b from-amber-950/15 to-zinc-900/60 p-5 sm:p-6 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-400">
            Weekly puzzle
          </p>
          <h2 className="mt-1 text-2xl font-bold text-zinc-100">
            Puzzle #{data.puzzle.number}
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            {weekRange(data.puzzle.publishAt, data.puzzle.closesAt)}
          </p>
        </div>
        <div className="text-right">
          <span
            className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${
              turnsLeft > 0
                ? 'border-amber-700/60 bg-amber-950/40 text-amber-300'
                : 'border-zinc-700 bg-zinc-900 text-zinc-400'
            }`}
          >
            {turnsLeft} {turnsLeft === 1 ? 'turn' : 'turns'} left
          </span>
          {user && stats ? (
            <p className="mt-2 text-xs text-zinc-500">
              Points {stats.totalPoints} · Streak {stats.currentStreak} · Best{' '}
              {stats.bestStreak}
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-5 space-y-2">
        <div className="rounded-xl border border-emerald-800/40 bg-emerald-950/15 px-3 py-2.5">
          <div className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-emerald-700 bg-emerald-950 text-xs font-bold text-emerald-300">
              i
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-emerald-200">
                How to play
              </p>
              <p className="mt-0.5 text-sm text-zinc-400">
                Start with this guide, then open up to {totalHints} hints. Every
                hint or guess costs one turn — solve earlier to keep more
                points.
              </p>
            </div>
          </div>
        </div>

        {Array.from({ length: totalHints }, (_, index) => {
          const unlocked = index < hintsOpened;
          const missed = missedHint === index;

          return (
            <div
              key={index}
              className={`flex items-start gap-3 rounded-xl border px-3 py-2.5 transition ${
                missed
                  ? 'border-red-800/70 bg-red-950/40'
                  : unlocked
                    ? 'border-emerald-800/50 bg-emerald-950/20'
                    : 'border-zinc-800 bg-zinc-950/40'
              }`}
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                  missed
                    ? 'border-red-700 bg-red-950 text-red-300'
                    : unlocked
                      ? 'border-emerald-700 bg-emerald-950 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-500'
                }`}
              >
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                {unlocked ? (
                  <p className="text-sm text-zinc-200">
                    {data.puzzle.clues[index]}
                  </p>
                ) : (
                  <p className="text-sm italic text-zinc-500">
                    Hint locked — open it to reveal one clue.
                  </p>
                )}
                {missed ? (
                  <span className="mt-1 inline-flex rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                    Missed
                  </span>
                ) : null}
              </div>
              {!unlocked ? (
                <button
                  type="button"
                  onClick={() => void handleSkip()}
                  disabled={busy || finished || turnsLeft <= 0}
                  className="shrink-0 rounded-lg border border-amber-700/60 px-2.5 py-1 text-[11px] font-semibold text-amber-300 transition hover:border-amber-500 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Open hint · −1 turn
                </button>
              ) : null}
            </div>
          );
        })}
      </div>

      {!finished ? (
        <div className="mt-5">
          <label
            className="text-sm font-medium text-zinc-300"
            htmlFor="puzzle-guess"
          >
            Your guess
          </label>
          <div className="relative mt-1.5">
            <div className="flex items-center rounded-lg border border-zinc-700 bg-zinc-950 focus-within:border-emerald-500">
              <input
                id="puzzle-guess"
                type="search"
                value={selected ? selected.title : query}
                onChange={(event) => {
                  setSelected(null);
                  setQuery(event.target.value);
                }}
                onFocus={() => {
                  if (suggestions.length > 0) {
                    setOpen(true);
                  }
                }}
                onBlur={() => {
                  requestToken.current += 1;
                  setOpen(false);
                  setActiveIndex(-1);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    setOpen(false);
                  } else if (event.key === 'ArrowDown' && open) {
                    event.preventDefault();
                    setActiveIndex((current) =>
                      Math.min(current + 1, suggestions.length - 1),
                    );
                  } else if (event.key === 'ArrowUp' && open) {
                    event.preventDefault();
                    setActiveIndex((current) => Math.max(current - 1, -1));
                  } else if (
                    event.key === 'Enter' &&
                    open &&
                    activeIndex >= 0 &&
                    suggestions[activeIndex]
                  ) {
                    event.preventDefault();
                    setSelected(suggestions[activeIndex]);
                    setOpen(false);
                  }
                }}
                placeholder="Type a series name…"
                className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-500"
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => void handleGuess()}
                disabled={(!selected && query.trim().length === 0) || busy}
                className="m-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busy ? 'Guessing…' : 'Guess'}
              </button>
            </div>

            {open && suggestions.length > 0 && !selected ? (
              <ul className="absolute left-0 right-0 top-full z-30 mt-1 max-h-80 overflow-auto rounded-lg border border-zinc-700 bg-zinc-900 shadow-xl">
                {suggestions.map((series, index) => (
                  <li key={series.tmdbId}>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setSelected(series);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition ${
                        index === activeIndex
                          ? 'bg-zinc-800 text-white'
                          : 'text-zinc-200 hover:bg-zinc-800'
                      }`}
                    >
                      <span className="relative h-10 w-7 shrink-0 overflow-hidden rounded bg-zinc-800">
                        {series.posterPath ? (
                          <Image
                            src={`${TMDB_POSTER_BASE}${series.posterPath}`}
                            alt=""
                            fill
                            sizes="28px"
                            className="object-cover"
                          />
                        ) : null}
                      </span>
                      <span className="truncate">{series.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <p className="mt-1.5 text-xs text-zinc-500">
            Pick a series from the list or type its exact name — the turn is
            spent when you guess.
          </p>
        </div>
      ) : null}

      {error ? (
        <p
          className="mt-4 rounded-lg bg-red-950/50 px-3 py-2 text-sm text-red-300"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {finished ? (
        <div className="mt-5 rounded-xl border border-zinc-800 bg-zinc-950/50 p-4">
          <p
            className={`text-sm font-semibold ${
              solved ? 'text-emerald-300' : 'text-zinc-300'
            }`}
          >
            {solved
              ? `Solved · +${attempt?.points ?? 0} points`
              : 'Puzzle complete · 0 points'}
          </p>

          {solved ? (
            <button
              type="button"
              onClick={() => setCelebrationOpen(true)}
              className="mt-2 rounded-lg border border-emerald-700/60 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:border-emerald-500 hover:text-emerald-200"
            >
              Share your result
            </button>
          ) : null}

          {answer ? (
            <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
              <Link
                href={`/series/${answerSlug}`}
                className="flex min-w-0 items-center gap-3"
              >
                <span className="relative h-16 w-11 shrink-0 overflow-hidden rounded bg-zinc-800">
                  {answer.posterPath ? (
                    <Image
                      src={`${TMDB_POSTER_BASE}${answer.posterPath}`}
                      alt=""
                      fill
                      sizes="44px"
                      className="object-cover"
                    />
                  ) : null}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-zinc-100">
                    {answer.title}
                  </span>
                  <span className="mt-0.5 block text-xs text-zinc-500">
                    The answer
                  </span>
                </span>
              </Link>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <WatchedButton
                  tmdbId={answer.tmdbId}
                  variant="detail"
                  onWatched={() => {
                    if (answerSlug) {
                      router.push(`/series/${answerSlug}#verdict`);
                    }
                  }}
                />
                <WatchlistButton tmdbId={answer.tmdbId} />
              </div>
            </div>
          ) : null}

          {attempt && attempt.guessLog.length > 0 ? (
            <div className="mt-3 space-y-1">
              {attempt.guessLog.map((guess, index) => (
                <p key={`${guess.tmdbId}-${index}`} className="text-xs">
                  <span
                    className={
                      guess.correct ? 'text-emerald-300' : 'text-red-300'
                    }
                  >
                    {guess.correct ? 'Correct' : 'Miss'}
                  </span>{' '}
                  <span className="text-zinc-400">{guess.title}</span>
                </p>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {!user ? (
        <p className="mt-4 text-xs text-zinc-500">
          Playing as a guest —{' '}
          <Link
            href="/auth/register"
            className="text-emerald-400 hover:text-emerald-300"
          >
            create an account
          </Link>{' '}
          to keep your streak.
        </p>
      ) : null}

      <PuzzleCelebration
        open={celebrationOpen}
        onClose={() => setCelebrationOpen(false)}
        puzzleId={reopenedShare?.puzzleId ?? data.puzzle.id}
        puzzleNumber={reopenedShare?.puzzleNumber ?? data.puzzle.number}
        points={attempt?.points ?? reopenedShare?.points ?? 0}
        total={
          stats?.totalPoints ?? attempt?.points ?? reopenedShare?.points ?? 0
        }
        guest={!user}
        user={user}
        watchedHours={watchedHours}
      />

      {showMiss ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center motion-reduce:hidden"
        >
          <div className="miss-pop flex flex-col items-center rounded-2xl border border-red-700/70 bg-zinc-950/90 px-10 py-7 text-center shadow-2xl">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-white shadow-lg shadow-red-950/60">
              <svg
                viewBox="0 0 24 24"
                className="h-9 w-9"
                fill="none"
                stroke="currentColor"
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </span>
            <span className="mt-3 text-2xl font-extrabold tracking-wide text-red-300">
              MISS
            </span>
          </div>
        </div>
      ) : null}

      {resultOpen && finished && !solved ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/80 px-4 py-8 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="puzzle-result-title"
          onClick={() => setResultOpen(false)}
        >
          <div
            className="my-auto w-full max-w-md rounded-2xl border border-amber-800/50 bg-zinc-950 p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-400">
              Weekly puzzle
            </p>
            <h2
              id="puzzle-result-title"
              className="mt-1 text-2xl font-extrabold tracking-tight text-zinc-50"
            >
              {hintsOpened >= totalHints
                ? 'You used all the hints'
                : 'Out of turns'}
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              You earned{' '}
              <span className="font-semibold text-zinc-200">0 points</span> for
              this puzzle.
              {hintsOpened >= totalHints ? (
                <>
                  {' '}
                  Using the final hint cost you{' '}
                  <span className="font-semibold text-red-300">
                    {POINTS_LOST_WHEN_EXHAUSTED} points
                  </span>
                  .
                </>
              ) : null}
            </p>

            {answer ? (
              <Link
                href={`/series/${answerSlug}`}
                className="mt-4 flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3"
              >
                <span className="relative h-16 w-11 shrink-0 overflow-hidden rounded bg-zinc-800">
                  {answer.posterPath ? (
                    <Image
                      src={`${TMDB_POSTER_BASE}${answer.posterPath}`}
                      alt=""
                      fill
                      sizes="44px"
                      className="object-cover"
                    />
                  ) : null}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs text-zinc-500">
                    The answer was
                  </span>
                  <span className="block truncate text-sm font-semibold text-zinc-100">
                    {answer.title}
                  </span>
                  <span className="block text-xs text-zinc-500">
                    {answer.firstAirYear ?? '—'} ·{' '}
                    {answer.type === 'MINISERIES' ? 'Miniseries' : 'Series'}
                  </span>
                </span>
              </Link>
            ) : null}

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setResultOpen(false)}
                className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
