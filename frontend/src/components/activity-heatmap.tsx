'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  fetchActivity,
  type ActivityDay,
  type ActivityResponse,
} from '@/lib/activity-api';
import { buildSeriesSlugFromSeries } from '@/lib/series-slug';
import { MutedText, SectionTitle, Skeleton } from '@/components/ui';

const DAY_MS = 24 * 60 * 60 * 1000;

const LEVELS = [
  'bg-zinc-800/70',
  'bg-emerald-950',
  'bg-emerald-800',
  'bg-emerald-600',
  'bg-emerald-400',
];

function dayKeys(startDate: string, endDate: string): string[] {
  const start = Date.parse(`${startDate}T00:00:00.000Z`);
  const end = Date.parse(`${endDate}T00:00:00.000Z`);
  const keys: string[] = [];

  for (let time = start; time <= end; time += DAY_MS) {
    keys.push(new Date(time).toISOString().slice(0, 10));
  }

  return keys;
}

function levelFor(count: number): string {
  if (count <= 0) {
    return LEVELS[0];
  }

  if (count === 1) {
    return LEVELS[1];
  }

  if (count === 2) {
    return LEVELS[2];
  }

  if (count <= 4) {
    return LEVELS[3];
  }

  return LEVELS[4];
}

function formatDay(date: string, withYear = false): string {
  return new Date(`${date}T12:00:00.000Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: withYear ? 'numeric' : undefined,
    timeZone: 'UTC',
  });
}

function tooltip(day: ActivityDay): string {
  if (day.count === 0) {
    return `${formatDay(day.date)} — no series`;
  }

  const label = 'series';
  const names = day.series.map((series) => series.title).join(', ');

  return `${formatDay(day.date)} — ${day.count} ${label}: ${names}`;
}

export function ActivityHeatmap() {
  const [activity, setActivity] = useState<ActivityResponse | null>(null);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;

    fetchActivity()
      .then((result) => {
        if (!cancelled) {
          setActivity(result);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (activity && scrollRef.current) {
      scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
    }
  }, [activity]);

  const byDate = new Map<string, ActivityDay>(
    (activity?.days ?? []).map((day) => [day.date, day]),
  );
  const keys = activity ? dayKeys(activity.startDate, activity.endDate) : [];
  const selectedDay = selected ? byDate.get(selected) : undefined;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <SectionTitle>Your year in finishes</SectionTitle>
        <MutedText size="xs" as="span">
          {activity === null
            ? 'Loading…'
            : `${activity.total} series finished in the last year`}
        </MutedText>
      </div>
      <MutedText className="mt-1">
        Each square is a day — darker means more series finished that day.
      </MutedText>

      {error ? (
        <MutedText className="mt-3">
          Activity is unavailable right now.
        </MutedText>
      ) : null}

      <div ref={scrollRef} className="mt-4 overflow-x-auto pb-1">
        {activity === null ? (
          <Skeleton className="h-[105px] w-[742px] rounded-lg bg-zinc-900/60" />
        ) : (
          <div
            className="grid w-max"
            style={{
              gridTemplateRows: 'repeat(7, 11px)',
              gridAutoFlow: 'column',
              gridAutoColumns: '11px',
              gap: '3px',
            }}
          >
            {keys.map((key) => {
              const day = byDate.get(key) ?? {
                date: key,
                count: 0,
                series: [],
              };

              if (day.count === 0) {
                return (
                  <div
                    key={key}
                    title={tooltip(day)}
                    className={`h-[11px] w-[11px] rounded-[3px] ${levelFor(0)}`}
                  />
                );
              }

              return (
                <button
                  key={key}
                  type="button"
                  title={tooltip(day)}
                  aria-label={tooltip(day)}
                  aria-pressed={selected === key}
                  onClick={() =>
                    setSelected((current) => (current === key ? null : key))
                  }
                  className={`h-[11px] w-[11px] rounded-[3px] transition hover:ring-1 hover:ring-emerald-300 ${levelFor(day.count)}`}
                />
              );
            })}
          </div>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
        <span>Less</span>
        <span aria-hidden="true" className="flex items-center gap-1">
          {LEVELS.map((level) => (
            <i
              key={level}
              className={`h-[11px] w-[11px] rounded-[3px] ${level}`}
            />
          ))}
        </span>
        <span>More</span>
      </div>

      {selectedDay ? (
        <div className="mt-3 rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
          <p className="text-xs font-medium text-zinc-300">
            {formatDay(selectedDay.date, true)} ·{' '}
            {selectedDay.count === 1
              ? '1 series'
              : `${selectedDay.count} series`}
          </p>
          <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
            {selectedDay.series.map((series) => (
              <li key={series.tmdbId}>
                <Link
                  href={`/series/${buildSeriesSlugFromSeries(
                    series.originalTitle,
                    series.title,
                    series.tmdbId,
                  )}`}
                  className="text-sm text-emerald-300 underline-offset-2 hover:underline"
                >
                  {series.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
