'use client';

import { useRef, useState } from 'react';
import { SeriesLinkCard } from '@/components/series-link-card';
import { Button, Skeleton } from '@/components/ui';
import {
  fetchSeriesPlan,
  type Genre,
  type PlanItem,
  type PlanWindow,
  type SeriesPlanResponse,
} from '@/lib/series-api';
import { useCurrentUser } from '@/lib/use-current-user';

const WINDOW_OPTIONS: readonly { value: PlanWindow; label: string }[] = [
  { value: 'weekend', label: 'Weekend' },
  { value: 'week', label: 'One week' },
  { value: 'month', label: 'One month' },
];

/** Popular genres, matched against the real genre list from the API
 * so every chip sends a slug the backend actually knows. */
const POPULAR_GENRE_SLUGS = [
  'crime',
  'comedy',
  'drama',
  'mystery',
  'sci-fi-fantasy',
  'action-adventure',
  'thriller',
  'animation',
  'romance',
  'horror',
];

/** Mood-tile glyph + one-line hint per genre (mockup A). Genres not
 * listed here still render, with a neutral glyph and hint. */
const GENRE_MOOD: Record<string, { glyph: string; hint: string }> = {
  crime: { glyph: '⌕', hint: 'Cases & clues' },
  comedy: { glyph: '☺', hint: 'Light & short' },
  drama: { glyph: '◐', hint: 'The big stories' },
  mystery: { glyph: '✦', hint: 'One more episode' },
  'sci-fi-fantasy': { glyph: '⬡', hint: 'Strange worlds' },
  'action-adventure': { glyph: '➤', hint: 'Big set pieces' },
  thriller: { glyph: '◑', hint: 'Edge of your seat' },
  animation: { glyph: '✿', hint: 'Drawn worlds' },
  romance: { glyph: '♡', hint: 'Hearts first' },
  horror: { glyph: '☾', hint: 'Lights off' },
};

type PlannerStatus = 'idle' | 'loading' | 'error' | 'empty' | 'done';

function runtimeLine(item: PlanItem): string {
  const episodes = `${item.episodeCount} ${
    item.episodeCount === 1 ? 'episode' : 'episodes'
  }`;
  const minutes = item.totalRuntimeMinutes;
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return episodes;
  }
  const about = item.runtimeEstimated ? 'about ' : '';
  if (minutes < 60) {
    return `${episodes} · ${about}${Math.round(minutes)} minutes`;
  }
  const hours = minutes / 60;
  const rounded =
    hours >= 10
      ? String(Math.round(hours))
      : hours.toFixed(1).replace(/\.0$/, '');
  return `${episodes} · ${about}${rounded} hours`;
}

function finishLine(item: PlanItem): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(item.finishDate ?? '');
  if (!match) {
    return null;
  }
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const formatted = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
  return `Finish by ${formatted}`;
}

/**
 * "Plan your time" band between the hero and the filters (mockup A:
 * segmented time control + mood tiles, medium result cards).
 * Results appear only after Find; each card can be replaced without
 * repeats. Self-contained state — filters, rails and infinite
 * scroll below are untouched.
 */
export function TimePlanner({ genres }: { genres: Genre[] }) {
  const { user, loading: authLoading } = useCurrentUser();
  const [planWindow, setPlanWindow] = useState<PlanWindow>('weekend');
  const [genre, setGenre] = useState('');
  const [status, setStatus] = useState<PlannerStatus>('idle');
  const [plan, setPlan] = useState<SeriesPlanResponse | null>(null);
  const [items, setItems] = useState<PlanItem[]>([]);
  const [replacingId, setReplacingId] = useState<number | null>(null);
  const [replaceNotes, setReplaceNotes] = useState<Record<number, string>>({});
  const replacedIdsRef = useRef<number[]>([]);
  const requestRef = useRef(0);

  const genreOptions = [
    { value: '', label: 'Any genre', glyph: '◎', hint: 'Surprise me' },
    ...POPULAR_GENRE_SLUGS.flatMap((slug) => {
      const match = genres.find((item) => item.slug === slug);
      if (!match) {
        return [];
      }
      const mood = GENRE_MOOD[slug] ?? { glyph: '◎', hint: 'Your call' };
      return [{ value: match.slug, label: match.name, ...mood }];
    }).slice(0, 5),
  ];

  async function handleFind() {
    const request = ++requestRef.current;
    setStatus('loading');
    setReplaceNotes({});
    replacedIdsRef.current = [];

    try {
      const response = await fetchSeriesPlan({
        window: planWindow,
        genre: genre || undefined,
      });
      if (request !== requestRef.current) {
        return;
      }
      setPlan(response);
      setItems(response.items.slice(0, 3));
      setStatus(response.items.length > 0 ? 'done' : 'empty');
    } catch {
      if (request === requestRef.current) {
        setStatus('error');
      }
    }
  }

  async function handleReplace(item: PlanItem) {
    if (replacingId !== null) {
      return;
    }
    setReplacingId(item.tmdbId);
    setReplaceNotes((notes) => ({ ...notes, [item.tmdbId]: '' }));

    const exclude = [
      ...items.map((shown) => shown.tmdbId),
      ...replacedIdsRef.current,
    ];

    try {
      const response = await fetchSeriesPlan({
        window: planWindow,
        genre: genre || undefined,
        exclude,
      });
      const shownIds = new Set(items.map((shown) => shown.tmdbId));
      const replacement = response.items.find(
        (candidate) => !shownIds.has(candidate.tmdbId),
      );

      if (!replacement) {
        setReplaceNotes((notes) => ({
          ...notes,
          [item.tmdbId]: 'No other match fits this window yet.',
        }));
        return;
      }

      replacedIdsRef.current = [...replacedIdsRef.current, item.tmdbId];
      setPlan(response);
      setItems((current) =>
        current.map((shown) =>
          shown.tmdbId === item.tmdbId ? replacement : shown,
        ),
      );
    } catch {
      setReplaceNotes((notes) => ({
        ...notes,
        [item.tmdbId]: 'Could not load a replacement — try again.',
      }));
    } finally {
      setReplacingId(null);
    }
  }

  return (
    <section
      aria-label="Plan your time"
      className="rounded-[20px] border border-emerald-300/[0.28] bg-gradient-to-b from-emerald-300/[0.07] to-emerald-300/[0.03] px-4 py-5 sm:px-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h2 className="text-xl font-extrabold tracking-tight text-zinc-50">
            Plan your time
          </h2>
          <p className="mt-1 max-w-md text-sm leading-relaxed text-zinc-400">
            Tell us how long you have. We pick finished series you can actually
            complete.
          </p>
        </div>

        {/* Segmented time control (mockup A): one clear pill group. */}
        <div
          role="radiogroup"
          aria-label="Time window"
          className="inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-white/[0.12] bg-black/35 p-1"
        >
          {WINDOW_OPTIONS.map((option) => {
            const selected = option.value === planWindow;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setPlanWindow(option.value)}
                className={`min-h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-full px-4 text-sm font-bold transition duration-200 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 sm:px-5 ${
                  selected
                    ? 'bg-emerald-300 text-emerald-950'
                    : 'text-zinc-400 hover:bg-white/[0.07] hover:text-white'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mood tiles (mockup A): tappable genre cards with a hint,
          not a plain chip row. */}
      <div
        role="radiogroup"
        aria-label="Genre"
        className="mt-4 grid grid-cols-3 gap-2 sm:gap-2.5 lg:grid-cols-6"
      >
        {genreOptions.map((option) => {
          const selected = option.value === genre;
          return (
            <button
              key={option.value || 'any'}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setGenre(option.value)}
              className={`flex min-h-[6rem] cursor-pointer flex-col items-center justify-center gap-1 rounded-[14px] border px-2 py-3 text-center transition duration-200 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 sm:min-h-[6.5rem] sm:px-3 ${
                selected
                  ? 'border-[#3ecf8e] bg-[#3ecf8e]/[0.1]'
                  : 'border-white/[0.12] bg-white/[0.04] hover:-translate-y-0.5 hover:border-emerald-300/60 motion-reduce:hover:translate-y-0'
              }`}
            >
              {/* Fixed-height glyph slot: every tile's label starts at
                  the same y whatever the glyph's font metrics. */}
              <span
                aria-hidden="true"
                className={`flex h-6 items-center justify-center text-xl leading-none ${
                  selected ? 'text-[#5ee0a5]' : 'text-emerald-300'
                }`}
              >
                {option.glyph}
              </span>
              <span className="block max-w-full break-words text-[13px] font-bold leading-snug text-zinc-100 sm:text-sm">
                {option.label}
              </span>
              <span
                className={`block max-w-full break-words text-[11px] leading-snug sm:text-[11.5px] ${
                  selected ? 'text-zinc-300' : 'text-zinc-400'
                }`}
              >
                {option.hint}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          disabled={status === 'loading'}
          onClick={() => void handleFind()}
          className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full bg-[#3ecf8e] px-8 py-3 text-[15px] font-extrabold text-[#06251a] transition duration-200 ease-out hover:bg-[#5ee0a5] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {status === 'loading' ? 'Finding…' : 'Find my three'}
        </button>
        {plan && status === 'done' ? (
          <p
            role="status"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#3ecf8e]/50 bg-[#3ecf8e]/[0.12] px-4 py-2 text-sm font-bold text-[#a7f3cd]"
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="h-4 w-4 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.25}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            About {plan.episodesPerDay}{' '}
            {plan.episodesPerDay === 1 ? 'episode' : 'episodes'} a day
          </p>
        ) : (
          <p className="text-xs text-zinc-400">
            Finished series that fit the time you have.
          </p>
        )}
        {!authLoading && !user ? (
          <p className="text-xs text-zinc-400">
            Log in to hide series you already watched.
          </p>
        ) : null}
      </div>

      {status === 'loading' ? (
        <div
          className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-3"
          aria-label="Loading suggestions"
        >
          {[0, 1, 2].map((index) => (
            <Skeleton
              key={index}
              className="h-[156px] w-full rounded-xl border border-zinc-800 bg-zinc-900 sm:h-[174px]"
            />
          ))}
        </div>
      ) : status === 'error' ? (
        <div className="mt-3 flex flex-wrap items-center gap-3" role="alert">
          <p className="text-sm text-red-300">
            Could not load suggestions. Nothing was lost — try again.
          </p>
          <Button
            variant="primary"
            size="sm"
            type="button"
            onClick={() => void handleFind()}
          >
            Try again
          </Button>
        </div>
      ) : status === 'empty' ? (
        <p className="mt-3 text-sm text-zinc-300">
          No good match fits that window yet — try a longer window or another
          genre.
        </p>
      ) : status === 'done' ? (
        <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-3">
          {items.map((item) => {
            const finish = finishLine(item);
            const note = replaceNotes[item.tmdbId];
            return (
              <div key={item.tmdbId} className="flex w-full flex-col">
                <SeriesLinkCard series={item} layout="medium" />
                <div className="mt-2 rounded-xl border border-emerald-300/20 bg-emerald-300/[0.05] px-3 py-2 text-[13px] leading-5 text-zinc-300">
                  <p className="font-semibold text-zinc-100">
                    {runtimeLine(item)}
                  </p>
                  {finish ? <p>{finish}</p> : null}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  disabled={replacingId !== null}
                  onClick={() => void handleReplace(item)}
                  className="mt-1 self-start"
                >
                  {replacingId === item.tmdbId ? 'Replacing…' : 'Replace'}
                </Button>
                {note ? (
                  <p className="text-xs text-zinc-400" role="status">
                    {note}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
