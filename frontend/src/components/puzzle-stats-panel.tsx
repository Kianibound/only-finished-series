'use client';

import { useEffect, useState } from 'react';
import { fetchPuzzleStats, type PuzzleStatsResponse } from '@/lib/puzzle-api';
import { Card, MutedText } from '@/components/ui';

interface PuzzleStatsPanelProps {
  refreshKey?: number;
}

interface StatCard {
  label: string;
  value: number;
}

export function PuzzleStatsPanel({ refreshKey = 0 }: PuzzleStatsPanelProps) {
  const [stats, setStats] = useState<PuzzleStatsResponse | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    fetchPuzzleStats()
      .then((result) => {
        if (!cancelled) {
          setStats(result);
          setError(false);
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
  }, [refreshKey]);

  const cards: StatCard[] = stats
    ? [
        { label: 'Played', value: stats.played },
        { label: 'Won', value: stats.won },
        { label: 'Lost', value: stats.lost },
        { label: 'Points', value: stats.totalPoints },
      ]
    : [];

  return (
    <section
      className="rounded-2xl border border-emerald-800/60 bg-gradient-to-br from-emerald-950/70 via-zinc-900 to-zinc-900 p-5"
      aria-labelledby="puzzle-stats-heading"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="puzzle-stats-heading"
          className="text-xs font-medium uppercase tracking-wide text-emerald-400"
        >
          Your puzzle record
        </h2>
        {stats && (stats.currentStreak > 0 || stats.bestStreak > 0) ? (
          <p className="text-xs text-zinc-400">
            Streak {stats.currentStreak} · Best {stats.bestStreak}
          </p>
        ) : null}
      </div>

      {error ? (
        <MutedText className="mt-3">
          Could not load your puzzle stats.
        </MutedText>
      ) : stats === null ? (
        <MutedText className="mt-3">Loading puzzle stats…</MutedText>
      ) : (
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {cards.map((card) => (
            <Card padding="sm"
              key={card.label}
            >
              <dt className="text-xs text-zinc-400">{card.label}</dt>
              <dd className="mt-1 text-xl font-bold text-zinc-100">
                {card.value.toLocaleString('en-US')}
              </dd>
            </Card>
          ))}
        </dl>
      )}
    </section>
  );
}
