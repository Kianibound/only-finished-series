'use client';

import { useEffect, useState } from 'react';
import { RecapShareModal } from '@/components/recap-share-modal';
import type { UserProfile } from '@/lib/api-client';
import { avatarUrl } from '@/lib/avatar';
import {
  fetchRecap,
  fetchRecapPeriods,
  type RecapPeriodDescriptor,
  type RecapResponse,
} from '@/lib/recap-api';
import type { RecapCardData } from '@/lib/recap-share';
import {
  Button,
  Card,
  MutedText,
  SectionTitle,
  Skeleton,
} from '@/components/ui';

interface RecapsPanelProps {
  user: UserProfile;
}

function durationLabel(recap: RecapResponse): string {
  const series = recap.stats?.longestSeries;

  if (!series) {
    return 'longest series';
  }

  if (series.minutes > 0) {
    return `longest series · ≈ ${Math.round(series.minutes / 60)}h`;
  }

  return `longest series · ${series.episodeCount} episodes`;
}

export function RecapsPanel({ user }: RecapsPanelProps) {
  const [periods, setPeriods] = useState<RecapPeriodDescriptor[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [recap, setRecap] = useState<RecapResponse | null>(null);
  const [loadingPeriods, setLoadingPeriods] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    fetchRecapPeriods()
      .then((result) => {
        if (cancelled) {
          return;
        }

        setPeriods(result.periods);
        setSelected(result.periods[0]?.periodKey ?? null);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Could not load your recap periods.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingPeriods(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selected) {
      return;
    }

    let cancelled = false;

    fetchRecap(selected)
      .then((result) => {
        if (!cancelled) {
          setRecap(result);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Could not load this recap. Please try again.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selected, refreshKey]);

  function selectPeriod(periodKey: string): void {
    setSelected(periodKey);
    setRecap(null);
    setError(null);
  }

  function retry(): void {
    setRecap(null);
    setError(null);
    setRefreshKey((current) => current + 1);
  }

  if (loadingPeriods) {
    return (
      <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
        <div className="flex flex-wrap gap-2" aria-hidden="true">
          <Skeleton className="h-9 w-36 rounded-full bg-zinc-800" />
          <Skeleton className="h-9 w-36 rounded-full bg-zinc-800" />
          <Skeleton className="h-9 w-28 rounded-full bg-zinc-800" />
        </div>
        <Skeleton
          className="mt-5 h-[420px] rounded-xl bg-zinc-900"
          aria-hidden="true"
        />
      </section>
    );
  }

  if (periods.length === 0) {
    return (
      <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6 text-sm text-zinc-400">
        {error ?? 'Recaps are not available yet.'}
      </section>
    );
  }

  const stats = recap?.stats ?? null;
  const cardData: RecapCardData | null =
    recap && stats
      ? {
          periodLabel: recap.label,
          seriesCount: stats.seriesCount,
          hours: Math.round(stats.totalMinutes / 60),
          genre: stats.favouriteGenre?.name ?? null,
          network: stats.topNetwork?.name ?? null,
          longestHours:
            stats.longestSeries && stats.longestSeries.minutes > 0
              ? Math.round(stats.longestSeries.minutes / 60)
              : null,
          name: user.name || 'Member',
          avatar: avatarUrl(user.id, user.avatar?.version),
        }
      : null;

  return (
    <section
      id="profile-panel-recaps"
      role="tabpanel"
      aria-labelledby="profile-tab-recaps"
      className="mt-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <SectionTitle>Your watching recap</SectionTitle>
        <MutedText size="xs" as="span">
          Gregorian calendar
        </MutedText>
      </div>

      <div
        className="mt-3 flex flex-wrap gap-2"
        role="group"
        aria-label="Recap period"
      >
        {periods.map((period) => (
          <button
            key={period.periodKey}
            type="button"
            onClick={() => selectPeriod(period.periodKey)}
            aria-pressed={selected === period.periodKey}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              selected === period.periodKey
                ? 'border-amber-500 bg-amber-950/40 text-amber-200'
                : 'border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
            }`}
          >
            {period.label}
          </button>
        ))}
      </div>

      {error ? (
        <Card tone="danger" className="mt-4 text-sm text-red-200">
          <p>{error}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-3 rounded-lg border border-red-800/60 px-3 py-1.5 text-xs font-semibold text-red-200 transition hover:border-red-600"
          >
            Try again
          </button>
        </Card>
      ) : !recap ? (
        <MutedText className="mt-4">Loading this recap…</MutedText>
      ) : recap.empty || !stats ? (
        <Card padding="lg" className="mt-4 text-sm text-zinc-400">
          <p className="font-semibold text-zinc-200">
            Nothing freshly watched in {recap.label}.
          </p>
          <p className="mt-1">
            Only series marked as freshly watched count toward a recap. Series
            you mark “watched before” still count on your profile, but not here.
          </p>
        </Card>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Card padding="sm" className="text-center">
              <p className="text-2xl font-extrabold text-amber-300">
                {stats.seriesCount.toLocaleString('en-US')}
              </p>
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                series finished
              </p>
            </Card>
            <Card padding="sm" className="text-center">
              <p className="text-2xl font-extrabold text-emerald-300">
                ≈ {Math.round(stats.totalMinutes / 60).toLocaleString('en-US')}
              </p>
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                hours watched
              </p>
            </Card>
            <Card padding="sm" className="text-center">
              <p className="truncate text-lg font-bold text-zinc-100">
                {stats.favouriteGenre?.name ?? '—'}
              </p>
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                top genre
              </p>
            </Card>
            <Card padding="sm" className="text-center">
              <p className="truncate text-lg font-bold text-zinc-100">
                {stats.topNetwork?.name ?? '—'}
              </p>
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                top network
              </p>
            </Card>
            <Card padding="sm" className="text-center">
              <p className="truncate text-lg font-bold text-zinc-100">
                {stats.longestSeries?.title ?? '—'}
              </p>
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                {durationLabel(recap)}
              </p>
            </Card>
          </div>
          <Card
            tone="warning"
            className="mt-4 flex flex-wrap items-center justify-between gap-3"
          >
            <MutedText className="max-w-xl">
              Share a spoiler-free card with your series count, hours, top genre
              and top network. Series titles never appear on the card.
            </MutedText>
            <Button
              variant="warning"
              size="md"
              type="button"
              onClick={() => setShareOpen(true)}
              disabled={!cardData}
            >
              Share your recap
            </Button>
          </Card>
        </>
      )}

      {cardData && recap ? (
        <RecapShareModal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          period={recap.periodKey}
          data={cardData}
        />
      ) : null}
    </section>
  );
}
