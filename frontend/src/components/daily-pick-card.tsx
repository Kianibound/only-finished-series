'use client';

import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';
import { ConfirmModal } from '@/components/confirm-modal';
import { SeriesLinkCard } from '@/components/series-link-card';
import {
  acceptDailyPick,
  drawDailyPick,
  fetchDailyPick,
  rerollDailyPick,
  type DailyPickFilters,
  type DailyPickResponse,
  type DailyPickSeries,
} from '@/lib/daily-pick-api';
import { fetchGenres, type Genre } from '@/lib/series-api';

interface DailyPickCardProps {
  watchlistTotal: number;
  watchlistLoading: boolean;
}

type BusyAction = 'draw' | 'reroll' | 'accept' | null;

function durationLabel(series: DailyPickSeries): string {
  if (series.episodeRuntime && series.episodeRuntime > 0) {
    const totalMinutes = series.episodeCount * series.episodeRuntime;
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    return `≈ ${hours}h${minutes > 0 ? ` ${minutes}m` : ''} total`;
  }

  return `${series.episodeCount.toLocaleString('en-US')} episodes`;
}

function statusLabel(status: string): string {
  return status.replaceAll('_', ' ').toLowerCase();
}

function typeLabel(type: DailyPickSeries['type']): string {
  return type === 'MINISERIES' ? 'Miniseries' : 'Series';
}

export function DailyPickCard({
  watchlistTotal,
  watchlistLoading,
}: DailyPickCardProps) {
  const [pick, setPick] = useState<DailyPickResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [type, setType] = useState<'' | 'SERIES' | 'MINISERIES'>('');
  const [genre, setGenre] = useState('');
  const [genres, setGenres] = useState<Genre[]>([]);
  const [confirmRerollOpen, setConfirmRerollOpen] = useState(false);
  const [exhaustedOpen, setExhaustedOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    fetchDailyPick()
      .then((result) => {
        if (!cancelled) {
          setPick(result);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError("Could not load today's pick. Please try again.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    fetchGenres()
      .then((result) => {
        if (!cancelled) {
          setGenres(result);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  function currentFilters(): DailyPickFilters {
    return {
      ...(type ? { type } : {}),
      ...(genre ? { genre } : {}),
    };
  }

  async function draw(filters: DailyPickFilters): Promise<void> {
    setBusy('draw');
    setError(null);
    setNotice(null);

    try {
      setPick(await drawDailyPick(filters));
    } catch {
      setError("Could not draw today's pick. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function performReroll(): Promise<void> {
    if (!pick?.series) {
      return;
    }

    setConfirmRerollOpen(false);
    setBusy('reroll');
    setError(null);
    setNotice(null);

    try {
      const result = await rerollDailyPick(currentFilters());
      setPick(result);

      if (result.reason === 'already-rerolled') {
        setExhaustedOpen(true);
      } else if (result.reason === 'no-other-match') {
        setNotice(
          'No other series matches those filters. Clear them and try the re-roll again — or keep today’s pick.',
        );
      } else {
        setNotice('Re-rolled — here is your new pick for today.');
      }
    } catch {
      setError('Could not re-roll. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  function handleRerollClick(): void {
    if (pick?.rerolled) {
      setExhaustedOpen(true);
      return;
    }

    setConfirmRerollOpen(true);
  }

  async function accept(): Promise<void> {
    setBusy('accept');
    setError(null);

    try {
      setPick(await acceptDailyPick());
      setNotice('Locked in — enjoy the watch.');
    } catch {
      setError('Could not lock in today’s pick. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  function updateType(value: '' | 'SERIES' | 'MINISERIES'): void {
    setType(value);
    setNotice(null);
    setPick((current) => (current ? { ...current, reason: null } : current));
  }

  function updateGenre(value: string): void {
    setGenre(value);
    setNotice(null);
    setPick((current) => (current ? { ...current, reason: null } : current));
  }

  function clearFilters(): void {
    updateType('');
    updateGenre('');
  }

  async function clearFiltersAndDraw(): Promise<void> {
    setType('');
    setGenre('');
    await draw({});
  }

  const filtersDisabled = busy !== null;
  const filterRow = (
    <div className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-xs font-medium text-zinc-400">
        Type
        <select
          value={type}
          onChange={(event) =>
            updateType(event.target.value as '' | 'SERIES' | 'MINISERIES')
          }
          disabled={filtersDisabled}
          className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none disabled:opacity-50"
        >
          <option value="">All types</option>
          <option value="SERIES">Series</option>
          <option value="MINISERIES">Miniseries</option>
        </select>
      </label>

      <label className="flex flex-col gap-1 text-xs font-medium text-zinc-400">
        Genre
        <select
          value={genre}
          onChange={(event) => updateGenre(event.target.value)}
          disabled={filtersDisabled}
          className="max-w-48 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none disabled:opacity-50"
        >
          <option value="">All genres</option>
          {genres.map((item) =>
            item.slug === 'animation' ? (
              <Fragment key="anime-animation">
                <option value="anime">Anime</option>
                <option value={item.slug}>{item.name}</option>
              </Fragment>
            ) : (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ),
          )}
          {genres.some((item) => item.slug === 'animation') ? null : (
            <option value="anime">Anime</option>
          )}
        </select>
      </label>
    </div>
  );

  if (loading) {
    return (
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 text-sm text-zinc-400">
        Loading today’s pick…
      </section>
    );
  }

  if (!pick?.series) {
    if (
      pick?.reason === 'empty-watchlist' ||
      (!watchlistLoading && watchlistTotal === 0)
    ) {
      return (
        <section className="rounded-2xl border border-amber-900/50 bg-gradient-to-br from-amber-950/40 via-zinc-900 to-zinc-950 p-5">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-400">
            Daily draw
          </p>
          <h2 className="mt-1 text-lg font-semibold text-zinc-100">
            Your watchlist is empty
          </h2>
          <p className="mt-1 max-w-xl text-sm text-zinc-400">
            Add a few finished series to your watchlist and we’ll pick one for
            you to watch each day.
          </p>
          <Link
            href="/browse"
            className="mt-4 inline-flex rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            Browse finished series
          </Link>
        </section>
      );
    }

    return (
      <section className="rounded-2xl border border-amber-900/50 bg-gradient-to-br from-amber-950/40 via-zinc-900 to-zinc-950 p-5">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-400">
          Daily draw
        </p>
        <h2 className="mt-1 text-lg font-semibold text-zinc-100">
          What should I watch today?
        </h2>
        <p className="mt-1 max-w-xl text-sm text-zinc-400">
          One pick from your watchlist per day — you can re-roll it once.
        </p>

        <div className="mt-4">{filterRow}</div>

        {pick?.reason === 'no-match' ? (
          <div className="mt-4 rounded-xl border border-amber-800/40 bg-amber-950/20 p-4 text-sm text-amber-100/80">
            <p>Nothing in your watchlist matches those filters.</p>
            <button
              type="button"
              onClick={() => void clearFiltersAndDraw()}
              disabled={filtersDisabled}
              className="mt-3 rounded-lg border border-amber-700/60 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:border-amber-500 disabled:opacity-50"
            >
              Clear filters and draw again
            </button>
          </div>
        ) : null}

        {error ? (
          <p className="mt-3 text-sm text-red-300" role="status">
            {error}
          </p>
        ) : null}

        <button
          type="button"
          onClick={() => void draw(currentFilters())}
          disabled={filtersDisabled}
          className="mt-4 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:cursor-wait disabled:opacity-60"
        >
          {busy === 'draw' ? 'Drawing…' : 'Draw my pick'}
        </button>
      </section>
    );
  }

  const series = pick.series;
  const infoLine = [
    durationLabel(series),
    series.genres.map((item) => item.name).join(', ') || 'No genre data',
    statusLabel(series.status),
    typeLabel(series.type),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section className="rounded-2xl border border-amber-900/50 bg-gradient-to-br from-amber-950/45 via-zinc-900 to-zinc-950 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-400">
            Daily draw
          </p>
          <h2 className="mt-1 text-lg font-semibold text-zinc-100">
            Today’s pick
          </h2>
        </div>
        <span className="text-xs text-zinc-500">{pick.dayKey}</span>
      </div>

      <div className="mt-4 flex flex-col gap-5 sm:flex-row">
        <div className="w-40 shrink-0">
          <SeriesLinkCard series={series} />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs text-zinc-400">{infoLine}</p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {pick.accepted ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700/60 bg-emerald-950/40 px-3 py-1.5 text-xs font-semibold text-emerald-300">
                Locked in for today ✓
              </span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleRerollClick}
                  disabled={filtersDisabled}
                  className="rounded-lg border border-amber-700/60 px-4 py-2 text-sm font-medium text-amber-200 transition hover:border-amber-500 hover:text-amber-100 disabled:cursor-wait disabled:opacity-50"
                >
                  {busy === 'reroll'
                    ? 'Re-rolling…'
                    : pick.rerolled
                      ? 'Re-roll again'
                      : 'Re-roll once'}
                </button>
                <button
                  type="button"
                  onClick={() => void accept()}
                  disabled={filtersDisabled}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-wait disabled:opacity-50"
                >
                  {busy === 'accept' ? 'Locking in…' : 'This is my pick'}
                </button>
              </>
            )}
          </div>

          {pick.rerolled ? (
            <p className="mt-2 text-[11px] text-zinc-500">
              Re-roll used today. A new pick arrives tomorrow.
            </p>
          ) : null}

          {notice ? (
            <p className="mt-3 text-sm text-amber-100/80" role="status">
              {notice}
            </p>
          ) : null}

          {pick.reason === 'no-other-match' ? (
            <button
              type="button"
              onClick={clearFilters}
              disabled={filtersDisabled}
              className="mt-2 text-xs font-medium text-amber-300 underline-offset-4 transition hover:text-amber-200 hover:underline disabled:opacity-50"
            >
              Clear filters
            </button>
          ) : null}

          {error ? (
            <p className="mt-3 text-sm text-red-300" role="status">
              {error}
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-4 border-t border-zinc-800/80 pt-3">
        {filterRow}
        <p className="mt-2 text-[11px] text-zinc-500">
          Filters apply when you draw or re-roll. Duration, genre and status are
          for reference only.
        </p>
      </div>

      <ConfirmModal
        open={confirmRerollOpen}
        title="Change your pick?"
        message="Are you sure? You can only change your pick once a day."
        cancelLabel="Keep this one"
        confirmLabel="Change it"
        tone="primary"
        busy={busy === 'reroll'}
        onConfirm={() => {
          void performReroll();
        }}
        onCancel={() => setConfirmRerollOpen(false)}
      />

      {exhaustedOpen ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-black/80 px-4 py-8 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="daily-reroll-title"
          onClick={() => setExhaustedOpen(false)}
        >
          <div
            className="my-auto w-full max-w-2xl rounded-2xl border border-amber-800/50 bg-zinc-950 p-6 shadow-2xl sm:p-8"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-400">
              That’s the daily dice
            </p>
            <h2
              id="daily-reroll-title"
              className="mt-1 text-3xl font-extrabold tracking-tight text-zinc-50 sm:text-4xl"
            >
              Don’t be so picky…
            </h2>
            <p className="mt-3 text-lg leading-7 text-zinc-300">
              Don’t be so picky — stick with this one and go watch it!
              <span className="ml-2" aria-hidden="true">
                🎬
              </span>
            </p>

            <div className="mt-6 w-full">
              <SeriesLinkCard series={series} />
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setExhaustedOpen(false)}
                className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
