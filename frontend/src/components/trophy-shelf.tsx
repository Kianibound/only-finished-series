'use client';

import { useEffect, useState } from 'react';
import { fetchBadges, type BadgeItem, type BadgeTier } from '@/lib/badges-api';
import { MutedText, SectionTitle, Skeleton } from '@/components/ui';

const TIER_STYLES: Record<BadgeTier, string> = {
  bronze: 'border-amber-700/60 bg-amber-950/40 text-amber-300',
  silver: 'border-zinc-400/50 bg-zinc-800 text-zinc-200',
  gold: 'border-amber-400/60 bg-amber-500/20 text-amber-200',
  platinum: 'border-emerald-400/60 bg-emerald-950/60 text-emerald-300',
};

const TIER_MEDALS: Record<BadgeTier, string> = {
  bronze: 'from-amber-800 to-amber-600',
  silver: 'from-zinc-500 to-zinc-300',
  gold: 'from-amber-500 to-yellow-300',
  platinum: 'from-emerald-600 to-emerald-300',
};

function badgeIcon(key: string): React.ReactNode {
  if (key.startsWith('hours-')) {
    return (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    );
  }

  if (key === 'first-anime') {
    return (
      <>
        <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
        <circle cx="12" cy="12" r="4" />
      </>
    );
  }

  if (key === 'first-miniseries') {
    return (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M7 9h10M7 13h6" />
      </>
    );
  }

  if (key === 'first-90s') {
    return (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    );
  }

  if (key === 'first-comment') {
    return (
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" />
    );
  }

  if (key === 'first-watchlist') {
    return <path d="M19 21 12 16 5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z" />;
  }

  if (key === 'genre-5') {
    return (
      <>
        <circle cx="7" cy="7" r="3" />
        <circle cx="17" cy="7" r="3" />
        <circle cx="12" cy="17" r="3" />
      </>
    );
  }

  return (
    <>
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
      <path d="M12 15v7" />
    </>
  );
}

function earnedLabel(earnedAt: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(earnedAt));
}

function progressLine(badge: BadgeItem): string {
  if (badge.earnedAt) {
    return 'Earned · tap for date';
  }

  if (badge.unit === null) {
    return 'Not earned yet';
  }

  const current = Math.min(badge.progress, badge.requirement);
  const remaining = Math.max(0, badge.requirement - current);

  return `${current} of ${badge.requirement} ${badge.unit} · ${remaining} to go`;
}

export function TrophyShelf() {
  const [badges, setBadges] = useState<BadgeItem[] | null>(null);
  const [error, setError] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    fetchBadges()
      .then((result) => {
        if (!cancelled) {
          setBadges(
            result.badges.filter((badge) => badge.family === 'milestone'),
          );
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

  const earnedCount = badges?.filter((badge) => badge.earnedAt).length ?? 0;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <SectionTitle>Trophy shelf</SectionTitle>
        <MutedText size="xs" as="span">
          {badges === null
            ? 'Loading…'
            : `${earnedCount} of ${badges.length} earned`}
        </MutedText>
      </div>
      <MutedText className="mt-1">
        Every trophy has a written rule. Earn one and it stays on your shelf —
        nothing here is bought or lost.
      </MutedText>

      {error ? (
        <MutedText className="mt-3">
          Trophies are unavailable right now.
        </MutedText>
      ) : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {badges === null
          ? Array.from({ length: 6 }, (_, index) => (
              <Skeleton
                key={index}
                className="h-36 rounded-xl border border-zinc-800 bg-zinc-900/60"
              />
            ))
          : badges.map((badge) => {
              const earned = badge.earnedAt !== null;
              const open = openKey === badge.key;

              return (
                <button
                  key={badge.key}
                  type="button"
                  onClick={() => setOpenKey(open ? null : badge.key)}
                  disabled={!earned}
                  aria-expanded={earned ? open : undefined}
                  className={`flex h-full flex-col items-start justify-start gap-2 rounded-xl border p-4 text-left transition ${
                    earned
                      ? 'border-zinc-700 bg-zinc-900/60 hover:border-amber-600/60'
                      : 'cursor-default border-zinc-800/80 bg-zinc-950/40 opacity-55'
                  }`}
                >
                  <div className="flex w-full items-start justify-between gap-2">
                    <span
                      aria-hidden="true"
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border ${
                        earned
                          ? `border-transparent bg-gradient-to-br text-zinc-950 ${TIER_MEDALS[badge.tier]}`
                          : 'border-zinc-700 bg-zinc-900 text-zinc-600'
                      }`}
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
                        {badgeIcon(badge.key)}
                      </svg>
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                        earned
                          ? TIER_STYLES[badge.tier]
                          : 'border-zinc-800 bg-zinc-900 text-zinc-600'
                      }`}
                    >
                      {badge.tier}
                    </span>
                  </div>

                  <h3
                    className={`text-sm font-semibold ${
                      earned ? 'text-zinc-100' : 'text-zinc-400'
                    }`}
                  >
                    {badge.title}
                  </h3>
                  <MutedText size="xs">{badge.rule}</MutedText>

                  <p
                    className={`mt-auto text-[11px] font-medium ${
                      earned ? 'text-amber-300' : 'text-zinc-400'
                    }`}
                  >
                    {open && badge.earnedAt
                      ? `Earned ${earnedLabel(badge.earnedAt)}`
                      : progressLine(badge)}
                  </p>
                </button>
              );
            })}
      </div>
    </div>
  );
}
