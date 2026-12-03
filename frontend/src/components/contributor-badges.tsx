'use client';

import { useEffect, useState } from 'react';
import {
  fetchContributions,
  type ContributionFamily,
  type ContributionFamilyKey,
} from '@/lib/contributions-api';

interface FamilyMeta {
  title: string;
  description: string;
  unit: string;
  comingSoon?: boolean;
  icon: React.ReactNode;
}

const FAMILY_META: Record<ContributionFamilyKey, FamilyMeta> = {
  comments: {
    title: 'Commentator',
    description: 'For joining the conversation under series.',
    unit: 'comments',
    icon: (
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" />
    ),
  },
  scores: {
    title: 'Ending Critic',
    description:
      'For scoring series 1–10 — the scores behind every “worth watching?” verdict.',
    unit: 'scores',
    icon: (
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    ),
  },
  puzzles: {
    title: 'Puzzle Regular',
    description: 'For showing up and playing the weekly puzzle.',
    unit: 'puzzles',
    comingSoon: true,
    icon: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m21 21-4.3-4.3" />
        <path d="M11 8v3l2 2" />
      </>
    ),
  },
  shares: {
    title: 'Sharer',
    description: 'For posting recap and puzzle cards to social networks.',
    unit: 'shares',
    comingSoon: true,
    icon: (
      <>
        <circle cx="18" cy="5" r="3" />
        <circle cx="6" cy="12" r="3" />
        <circle cx="18" cy="19" r="3" />
        <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
      </>
    ),
  },
};

const TIER_STYLES: Record<string, string> = {
  Bronze: 'border-amber-700/60 bg-amber-950/40 text-amber-300',
  Silver: 'border-zinc-500/60 bg-zinc-800 text-zinc-200',
  Gold: 'border-amber-400/60 bg-amber-500/20 text-amber-200',
  Platinum: 'border-emerald-400/60 bg-emerald-950/60 text-emerald-300',
};

function familyProgress(family: ContributionFamily): number {
  if (family.nextAt === null) {
    return 100;
  }

  if (family.nextAt <= 0) {
    return 0;
  }

  return Math.min(100, Math.round((family.count / family.nextAt) * 100));
}

function nextLine(family: ContributionFamily, unit: string): string {
  if (family.nextAt === null || family.remaining === null) {
    return 'Top tier reached';
  }

  const nextTier =
    family.tier === null
      ? 'Bronze'
      : family.tier === 'Bronze'
        ? 'Silver'
        : family.tier === 'Silver'
          ? 'Gold'
          : 'Platinum';

  return `${nextTier} at ${family.nextAt} ${unit} · ${family.remaining} to go`;
}

export function ContributorBadges() {
  const [families, setFamilies] = useState<ContributionFamily[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    fetchContributions()
      .then((result) => {
        if (!cancelled) {
          setFamilies(result.families);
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

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Contributor badges</h2>
        <span className="text-xs text-zinc-500">
          Four tracks that grow with you
        </span>
      </div>
      <p className="mt-1 text-sm text-zinc-400">
        Commenting, scoring, playing the puzzle, and sharing — each track levels
        up on its own.
      </p>

      {error ? (
        <p className="mt-3 text-sm text-zinc-400">
          Contributor badges are unavailable right now.
        </p>
      ) : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {families === null
          ? Array.from({ length: 4 }, (_, index) => (
              <div
                key={index}
                className="h-32 animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/60"
              />
            ))
          : families.map((family) => {
              const meta = FAMILY_META[family.key];
              const progress = familyProgress(family);
              const tierStyle = family.tier
                ? TIER_STYLES[family.tier]
                : 'border-zinc-700 bg-zinc-900 text-zinc-500';

              return (
                <article
                  key={family.key}
                  className="flex gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-amber-700/50 bg-amber-950/40 text-amber-300"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      {meta.icon}
                    </svg>
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-zinc-100">
                        {meta.title}
                      </h3>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${tierStyle}`}
                      >
                        {family.tier ?? 'Locked'}
                      </span>
                      {meta.comingSoon && family.count === 0 ? (
                        <span className="text-[10px] font-medium uppercase tracking-wide text-zinc-600">
                          Coming soon
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {meta.description}
                    </p>
                    <p className="mt-2 text-xs font-medium text-zinc-300">
                      {family.tier ?? 'Locked'} · {family.count} {meta.unit}
                    </p>
                    <div
                      className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-800"
                      role="img"
                      aria-label={`${progress}% toward the next tier`}
                    >
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-700 to-amber-400"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-zinc-500">
                      {nextLine(family, meta.unit)}
                    </p>
                  </div>
                </article>
              );
            })}
      </div>
    </div>
  );
}
