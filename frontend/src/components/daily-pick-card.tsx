'use client';

import { useEffect, useRef, useState } from 'react';
import { imageUrl, seriesArtworkPreloadProps } from '@/lib/images';
import Link from 'next/link';
import { ConfirmModal } from '@/components/confirm-modal';
import { ImageWithFallback } from '@/components/image-with-fallback';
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
import { useOptimisticSearchParams } from '@/lib/use-optimistic-search-params';
import { buildSeriesSlugFromSeries } from '@/lib/series-slug';
import {
  Badge,
  Button,
  Card,
  Eyebrow,
  MutedText,
  Dropdown,
  SectionTitle,
  buttonClasses,
  cardClasses,
} from '@/components/ui';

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
  // Draw filters live in the URL (pickType/pickGenre, distinct from
  // the profile watchlist filters) so tab switches, Back, and
  // refresh keep them.
  const { params, updateParams } = useOptimisticSearchParams();
  const typeParam = params.get('pickType');
  const type: '' | 'SERIES' | 'MINISERIES' =
    typeParam === 'SERIES' || typeParam === 'MINISERIES' ? typeParam : '';
  const genre = params.get('pickGenre') ?? '';

  function setType(value: '' | 'SERIES' | 'MINISERIES') {
    updateParams({ pickType: value || undefined });
  }

  function setGenre(value: string) {
    updateParams({ pickGenre: value || undefined });
  }
  const [genres, setGenres] = useState<Genre[]>([]);
  const [confirmRerollOpen, setConfirmRerollOpen] = useState(false);
  const [exhaustedOpen, setExhaustedOpen] = useState(false);
  const gotItRef = useRef<HTMLButtonElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!exhaustedOpen) {
      return;
    }

    openerRef.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setExhaustedOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    gotItRef.current?.focus();

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      openerRef.current?.focus();
    };
  }, [exhaustedOpen]);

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
    updateParams({ pickType: undefined, pickGenre: undefined });
    setNotice(null);
    setPick((current) => (current ? { ...current, reason: null } : current));
  }

  async function clearFiltersAndDraw(): Promise<void> {
    updateParams({ pickType: undefined, pickGenre: undefined });
    await draw({});
  }

  const filtersDisabled = busy !== null;
  const genreOptions = [
    { value: '', label: 'All genres' },
    ...genres.flatMap((item) =>
      item.slug === 'animation'
        ? [
            { value: 'anime', label: 'Anime' },
            { value: item.slug, label: item.name },
          ]
        : [{ value: item.slug, label: item.name }],
    ),
    ...(genres.some((item) => item.slug === 'animation')
      ? []
      : [{ value: 'anime', label: 'Anime' }]),
  ];

  const filterRow = (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1 text-xs font-medium text-zinc-400">
        Type
        <Dropdown
          label="Type"
          tone="amber"
          value={type}
          options={[
            { value: '', label: 'All types' },
            { value: 'SERIES', label: 'Series' },
            { value: 'MINISERIES', label: 'Miniseries' },
          ]}
          onChange={(value) =>
            updateType(value as '' | 'SERIES' | 'MINISERIES')
          }
          disabled={filtersDisabled}
          className="w-44"
        />
      </div>

      <div className="flex flex-col gap-1 text-xs font-medium text-zinc-400">
        Genre
        <Dropdown
          label="Genre"
          tone="amber"
          value={genre}
          options={genreOptions}
          onChange={updateGenre}
          disabled={filtersDisabled}
          className="w-48"
        />
      </div>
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
          <Eyebrow>Daily draw</Eyebrow>
          <SectionTitle className="mt-1 text-zinc-100">
            Your watchlist is empty
          </SectionTitle>
          <MutedText className="mt-1 max-w-xl">
            Add a few finished series to your watchlist and we’ll pick one for
            you to watch each day.
          </MutedText>
          <Link
            href="/browse"
            className={`${buttonClasses('warning', 'md')} mt-4`}
          >
            Browse finished series
          </Link>
        </section>
      );
    }

    return (
      <section className="rounded-2xl border border-amber-900/50 bg-gradient-to-br from-amber-950/40 via-zinc-900 to-zinc-950 p-5">
        <Eyebrow>Daily draw</Eyebrow>
        <SectionTitle className="mt-1 text-zinc-100">
          What should I watch today?
        </SectionTitle>
        <MutedText className="mt-1 max-w-xl">
          One pick from your watchlist per day — you can re-roll it once.
        </MutedText>

        <div className="mt-4">{filterRow}</div>

        {pick?.reason === 'no-match' ? (
          <Card tone="warning" className="mt-4 text-sm text-amber-100/80">
            <p>Nothing in your watchlist matches those filters.</p>
            <button
              type="button"
              onClick={() => void clearFiltersAndDraw()}
              disabled={filtersDisabled}
              className="mt-3 rounded-lg border border-amber-700/60 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:border-amber-500 disabled:opacity-50"
            >
              Clear filters and draw again
            </button>
          </Card>
        ) : null}

        {error ? (
          <p className="mt-3 text-sm text-red-300" role="status">
            {error}
          </p>
        ) : null}
        <Button
          variant="warning"
          size="md"
          type="button"
          onClick={() => void draw(currentFilters())}
          disabled={filtersDisabled}
          className="mt-4"
        >
          {busy === 'draw' ? 'Drawing…' : 'Draw my pick'}
        </Button>
      </section>
    );
  }

  const series = pick.series;
  const seriesHref = `/series/${buildSeriesSlugFromSeries(
    series.originalTitle,
    series.title,
    series.tmdbId,
  )}`;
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
          <Eyebrow>Daily draw</Eyebrow>
          <SectionTitle className="mt-1 text-zinc-100">
            Today’s pick
          </SectionTitle>
        </div>
        <MutedText size="xs" as="span">
          {pick.dayKey}
        </MutedText>
      </div>

      <div className="mt-4 flex flex-col gap-5 sm:flex-row">
        <div className="w-40 shrink-0">
          <SeriesLinkCard series={series} />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs text-zinc-400">{infoLine}</p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {pick.accepted ? (
              <Badge
                tone="emerald"
                size="md"
                className="gap-1.5 py-1.5 font-semibold"
              >
                Locked in for today ✓
              </Badge>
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
                <Button
                  variant="primary"
                  size="md"
                  type="button"
                  onClick={() => void accept()}
                  disabled={filtersDisabled}
                >
                  {busy === 'accept' ? 'Locking in…' : 'This is my pick'}
                </Button>
              </>
            )}
          </div>

          {pick.rerolled ? (
            <p className="mt-2 text-[11px] text-zinc-400">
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
        <p className="mt-2 text-[11px] text-zinc-400">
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
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 px-4 py-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="daily-reroll-title"
          onClick={() => setExhaustedOpen(false)}
        >
          <div
            className="max-h-[85dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-amber-800/50 bg-zinc-950 p-5 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-400">
              That’s the daily dice
            </p>
            <h2
              id="daily-reroll-title"
              className="mt-1 text-2xl font-extrabold tracking-tight text-zinc-50"
            >
              Don’t be so picky…
            </h2>

            <div
              className={`${cardClasses('default', 'sm')} mt-4 flex flex-col gap-4 sm:flex-row`}
            >
              <Link
                href={seriesHref}
                {...seriesArtworkPreloadProps(series)}
                className="w-32 shrink-0 self-start rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:w-40"
              >
                <span className="relative block aspect-[2/3] overflow-hidden rounded-lg bg-zinc-900">
                  {series.posterPath ? (
                    <ImageWithFallback
                      src={imageUrl(series.posterPath, 'poster-card') ?? ''}
                      alt={`${series.title} poster`}
                      sizes="160px"
                      className="object-cover"
                      fallback={
                        <MutedText
                          size="xs"
                          as="div"
                          className="flex h-full items-center justify-center px-3 text-center"
                        >
                          No poster available
                        </MutedText>
                      }
                    />
                  ) : (
                    <MutedText
                      size="xs"
                      as="div"
                      className="flex h-full items-center justify-center px-3 text-center"
                    >
                      No poster available
                    </MutedText>
                  )}
                </span>
              </Link>

              <div className="min-w-0 flex-1">
                <Link
                  href={seriesHref}
                  {...seriesArtworkPreloadProps(series)}
                  className="rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  <span className="block break-words text-lg font-semibold text-zinc-100">
                    {series.title}
                  </span>
                </Link>
                <p className="mt-1 text-xs text-zinc-400">{infoLine}</p>
                <p className="mt-3 text-sm leading-6 text-zinc-300">
                  Stick with this one and go watch it!
                  <span className="ml-2" aria-hidden="true">
                    🎬
                  </span>
                </p>
                <div className="mt-4 flex justify-end">
                  <Button
                    ref={gotItRef}
                    variant="ghost"
                    size="lg"
                    type="button"
                    onClick={() => setExhaustedOpen(false)}
                  >
                    Got it
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
