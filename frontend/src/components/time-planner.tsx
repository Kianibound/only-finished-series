'use client';

import { useRef, useState } from 'react';
import { ChoiceChips } from '@/components/choice-chips';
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
  'drama',
  'comedy',
  'crime',
  'mystery',
  'sci-fi-fantasy',
  'action-adventure',
  'thriller',
  'animation',
  'romance',
  'horror',
];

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
 * Slim "Plan your time" strip between the hero and the filters.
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
    { value: '', label: 'Any genre' },
    ...POPULAR_GENRE_SLUGS.flatMap((slug) => {
      const match = genres.find((item) => item.slug === slug);
      return match ? [{ value: match.slug, label: match.name }] : [];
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
      className="rounded-2xl border border-emerald-300/25 bg-emerald-300/[0.05] px-4 py-3.5 sm:px-5"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <h2 className="text-[15px] font-extrabold tracking-tight text-zinc-100">
          Plan your time
        </h2>
        <ChoiceChips
          label="Time window"
          options={WINDOW_OPTIONS}
          value={planWindow}
          onChange={setPlanWindow}
        />
        <ChoiceChips
          label="Genre"
          options={genreOptions}
          value={genre}
          onChange={setGenre}
        />
        <Button
          variant="primary"
          size="sm"
          type="button"
          disabled={status === 'loading'}
          onClick={() => void handleFind()}
          className="ml-auto"
        >
          {status === 'loading' ? 'Finding…' : 'Find'}
        </Button>
      </div>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
        {plan && status === 'done' ? (
          <span>About {plan.episodesPerDay} episodes a day.</span>
        ) : (
          <span>Finished series that fit the time you have.</span>
        )}
        {!authLoading && !user ? (
          <span>Log in to hide series you already watched.</span>
        ) : null}
      </div>

      {status === 'loading' ? (
        <div
          className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3"
          aria-label="Loading suggestions"
        >
          {[0, 1, 2].map((index) => (
            <Skeleton
              key={index}
              className="mx-auto aspect-[2/3] w-full max-w-[280px] rounded-xl border border-zinc-800 bg-zinc-900 sm:max-w-none"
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
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {items.map((item) => {
            const finish = finishLine(item);
            const note = replaceNotes[item.tmdbId];
            return (
              <div
                key={item.tmdbId}
                className="mx-auto flex w-full max-w-[280px] flex-col sm:max-w-none"
              >
                <SeriesLinkCard series={item} className="flex-1" />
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
