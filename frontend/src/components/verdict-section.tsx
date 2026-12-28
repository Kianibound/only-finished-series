'use client';

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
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
import { LoginModal } from '@/components/login-modal';
import { isValidScore, spectrumColor } from '@/components/worth-score-badge';

interface VerdictSectionProps {
  tmdbId: number;
  /** Quiet secondary action at the right of the score row (Report). */
  reportAction?: ReactNode;
}

const SCORES = Array.from({ length: 10 }, (_, index) => index + 1);

/**
 * Score buttons use the shared red-to-green spectrum (see
 * worth-score-badge). Selected buttons are filled with the spectrum
 * colour; unselected ones keep a subtle tint + outline so the number
 * stays readable at all times.
 */

function spectrumStyle(score: number, selected: boolean): CSSProperties {
  const hue = ((score - 1) / 9) * 130;

  if (selected) {
    return {
      backgroundColor: spectrumColor(score),
      borderColor: 'transparent',
      color: score >= 4 && score <= 7 ? '#101713' : '#ffffff',
    };
  }

  return {
    backgroundColor: `hsl(${hue} 72% 46% / 0.12)`,
    borderColor: `hsl(${hue} 72% 55% / 0.45)`,
    color: `hsl(${hue} 85% 78%)`,
  };
}

/** Average ring with count-up; ring + number take the spectrum colour. */
function ScoreRing({ average: rawAverage }: { average: number | null }) {
  const average = isValidScore(rawAverage) ? rawAverage : null;
  const [shown, setShown] = useState(0);
  const frameRef = useRef<number | null>(null);
  const circumference = 2 * Math.PI * 56;
  const target = average ?? 0;
  const color = average === null ? '#87a995' : spectrumColor(average);

  useEffect(() => {
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    if (reduced) {
      frameRef.current = requestAnimationFrame(() => setShown(target));
      return () => {
        if (frameRef.current !== null) {
          cancelAnimationFrame(frameRef.current);
        }
      };
    }

    const start = performance.now();
    const duration = 800;

    function tick(now: number) {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setShown(target * eased);

      if (progress < 1) {
        frameRef.current = requestAnimationFrame(tick);
      }
    }

    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
      }
    };
  }, [target]);

  return (
    <div
      className="relative h-24 w-24 flex-none sm:h-[118px] sm:w-[118px]"
      role="img"
      aria-label={
        average === null
          ? 'No rating data yet'
          : `Worth-watching score ${average.toFixed(1)} out of 10`
      }
    >
      <svg
        viewBox="0 0 118 118"
        aria-hidden="true"
        className="h-full w-full -rotate-90"
      >
        <circle
          cx="59"
          cy="59"
          r="56"
          fill="none"
          stroke="rgba(184,205,194,0.22)"
          strokeWidth="2.5"
        />
        <circle
          cx="59"
          cy="59"
          r="56"
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - shown / 10)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <b
          className="text-[30px] font-extrabold tracking-tight sm:text-4xl"
          style={{ color }}
        >
          {average === null ? '—' : shown.toFixed(1)}
        </b>
        <span className="mt-1.5 text-sm text-zinc-400">/ 10</span>
      </div>
    </div>
  );
}

export function VerdictSection({ tmdbId, reportAction }: VerdictSectionProps) {
  const { user } = useCurrentUser();
  const { isWatched } = useWatchedState(user?.id ?? null);
  const watched = user ? isWatched(tmdbId) : false;
  const [stats, setStats] = useState<VerdictStatsResponse | null>(null);
  const [myScore, setMyScore] = useState<number | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recorded, setRecorded] = useState(false);
  const [popScore, setPopScore] = useState<number | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginMounted, setLoginMounted] = useState(false);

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
      setPopScore(value);
      window.setTimeout(() => setPopScore(null), 320);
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

    // Inline change: clicking a new number saves it directly, no modal.
    void saveScore(score);
  }

  async function removeScore(): Promise<void> {
    setBusy(true);
    setError(null);

    try {
      await deleteVerdict(tmdbId);
      setMyScore(null);
      await refreshStats();
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 404) {
        setMyScore(null);
        await refreshStats();
      } else {
        setError('Could not delete your score. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  // The ring shows the blended worth-watching score: external
  // IMDb/TMDB data from day one, site votes blending in gradually.
  // The label always says where the number comes from.
  const sourceLabel =
    stats === null || stats.sources.length === 0
      ? null
      : stats.sources
          .map((source) => (source === 'imdb' ? 'IMDb' : 'TMDB'))
          .join(' + ');
  const communityText =
    stats === null
      ? 'Loading score…'
      : !isValidScore(stats.score)
        ? 'No rating data yet — be the first finished viewer to score the complete run.'
        : [
            sourceLabel ? `Based on ${sourceLabel}` : 'Based on site scores',
            stats.count > 0
              ? `${stats.count.toLocaleString('en-US')} site ${
                  stats.count === 1 ? 'score' : 'scores'
                }${isValidScore(stats.average) ? ` (avg ${stats.average.toFixed(1)})` : ''} blended in`
              : 'no site scores yet — yours will blend in',
          ].join(' · ') + '.';
  const breakdownText =
    stats === null
      ? null
      : [
          isValidScore(stats.imdbRating) && isValidScore(stats.imdbVotes)
            ? `IMDb ${stats.imdbRating.toFixed(1)} (${stats.imdbVotes.toLocaleString('en-US')} votes)`
            : null,
          stats.tmdbVotes > 0
            ? `TMDB ${stats.tmdbRating.toFixed(1)} (${stats.tmdbVotes.toLocaleString('en-US')} votes)`
            : null,
        ]
          .filter(Boolean)
          .join(' · ') || null;

  return (
    <section
      id="verdict"
      aria-labelledby="verdict-heading"
      className="mt-6 grid items-center gap-6 border-t border-white/10 pt-6 lg:grid-cols-[minmax(400px,0.92fr)_minmax(0,1.35fr)] lg:gap-10"
    >
      <div className="flex min-w-0 items-center gap-6">
        <ScoreRing average={stats?.score ?? null} />
        <div className="min-w-0">
          <h2
            id="verdict-heading"
            className="text-[28px] font-extrabold leading-[1.08] tracking-tight sm:text-[34px]"
          >
            Worth watching?
          </h2>
          <p className="mt-2.5 max-w-[34ch] text-[15.5px] leading-[1.55] text-zinc-400">
            {communityText}
          </p>
          {breakdownText ? (
            <p className="mt-1.5 text-[13px] leading-[1.5] text-zinc-500">
              {breakdownText}
            </p>
          ) : null}
        </div>
      </div>

      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="whitespace-nowrap text-[17px] font-bold">
            {user && watched
              ? `Your score: ${
                  myScore === undefined
                    ? '…'
                    : myScore === null
                      ? '—'
                      : `${myScore} / 10`
                }`
              : 'Your score'}
          </span>
          {user && watched && myScore !== null && myScore !== undefined ? (
            <button
              type="button"
              onClick={() => void removeScore()}
              disabled={busy}
              className="btn-underline relative min-h-11 px-2 py-1 text-[13.5px] font-semibold text-zinc-400 transition-colors duration-200 ease-out hover:text-red-300 disabled:cursor-wait disabled:opacity-60"
            >
              Delete score
            </button>
          ) : null}
          {reportAction ? (
            <span className="ml-auto">{reportAction}</span>
          ) : null}
        </div>

        {!user ? (
          <div className="flex flex-wrap items-center gap-3.5">
            <p className="text-[15px] leading-[1.55] text-zinc-400">
              Log in and mark it as watched to add your score.
            </p>
            <button
              type="button"
              onClick={() => {
                setLoginMounted(true);
                setLoginOpen(true);
              }}
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-emerald-300 bg-transparent px-5 text-sm font-semibold text-emerald-300 transition-[border-color,color,background-color,transform] duration-200 ease-out hover:border-[#eafff2] hover:bg-emerald-300/[0.07] hover:text-[#eafff2] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 active:scale-[0.97]"
            >
              Log in to score
            </button>
          </div>
        ) : !watched ? (
          <p className="text-[15px] leading-[1.55] text-zinc-400">
            Mark it as watched first — your score covers the whole run, ending
            included. Use the eye icon at the top of the panel.
          </p>
        ) : (
          <>
            <div
              className="grid grid-cols-5 gap-2 min-[480px]:grid-cols-10"
              role="radiogroup"
              aria-label="Your score from 1 to 10"
            >
              {SCORES.map((score) => {
                const selected = myScore === score;

                return (
                  <button
                    key={score}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => handleSelect(score)}
                    disabled={busy || myScore === undefined}
                    aria-label={`Score ${score} out of 10`}
                    style={spectrumStyle(score, selected)}
                    className={`h-[52px] min-w-10 rounded-full border text-base font-bold transition duration-150 ease-out hover:-translate-y-0.5 active:scale-95 disabled:cursor-wait disabled:opacity-60 ${
                      selected ? '-translate-y-0.5' : ''
                    } ${popScore === score ? 'score-pop' : ''}`}
                  >
                    {score}
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 text-[12.5px] text-zinc-400">
              {myScore
                ? 'Click another number to change your score — no extra step.'
                : 'Pick a number to score the complete run.'}
            </p>
            {error ? (
              <p className="mt-2 text-xs text-red-300" role="alert">
                {error}
              </p>
            ) : null}
          </>
        )}
      </div>

      {recorded ? (
        <div
          className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center px-4"
          role="status"
          aria-live="polite"
        >
          <div className="flex flex-col items-center rounded-2xl border border-emerald-700/60 bg-zinc-950/90 px-8 py-6 text-center shadow-2xl">
            <span className="verdict-pop inline-flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-emerald-950 shadow-lg shadow-emerald-950/60">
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
            <p className="verdict-rise mt-4 text-lg font-bold text-zinc-100">
              Your score was recorded
            </p>
          </div>
        </div>
      ) : null}

      {loginMounted ? (
        <LoginModal
          open={loginOpen}
          onClose={() => setLoginOpen(false)}
          title="Log in to score"
          description="Scores are saved to your account. Log in or create an account to add yours."
        />
      ) : null}
    </section>
  );
}
