'use client';

import { useEffect, useState } from 'react';
import { EndingVoteForm } from '@/components/ending-vote-form';
import { LoginModal } from '@/components/login-modal';
import { spectrumTextColor } from '@/components/worth-score-badge';
import { Button } from '@/components/ui';
import {
  fetchMyEndingVote,
  type EndingVote,
  type EndingVotesSummary,
  type QualityJourney,
} from '@/lib/ending-votes-api';
import { useCurrentUser } from '@/lib/use-current-user';
import { useWatchedState } from '@/lib/watched-state';

interface DetailInsightsStripProps {
  tmdbId: number;
  endingVotes: EndingVotesSummary | null;
  qualityJourney: QualityJourney | null;
  /** True when the episode-ratings chart renders further down the page. */
  hasEpisodeChart: boolean;
}

function percent(value: number): string {
  return `${Math.round(value)}%`;
}

/**
 * One calm strip in the detail info panel holding both new signals —
 * the ending verdict and the quality journey — as two compact rows,
 * not two cards. Absent data (old cache / no ratings) renders
 * nothing for that row; both absent renders no strip at all.
 */
export function DetailInsightsStrip({
  tmdbId,
  endingVotes: initialEndingVotes,
  qualityJourney,
  hasEpisodeChart,
}: DetailInsightsStripProps) {
  const { user, loading: authLoading } = useCurrentUser();
  const { isWatched } = useWatchedState(user?.id ?? null);
  const [endingVotes, setEndingVotes] = useState(initialEndingVotes);
  const [voteOpen, setVoteOpen] = useState(false);
  const [myVote, setMyVote] = useState<EndingVote | null>(null);
  const [myVoteLoaded, setMyVoteLoaded] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);

  const watched = user ? isWatched(tmdbId) : false;

  // Prefill + "Your ending vote" label need the current vote; only
  // fetched for logged-in viewers, and failure just leaves it empty.
  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;
    fetchMyEndingVote(tmdbId)
      .then((vote) => {
        if (!cancelled) {
          setMyVote(vote);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setMyVoteLoaded(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [tmdbId, user]);

  if (!endingVotes && !qualityJourney) {
    return null;
  }

  const percentages = endingVotes?.percentages ?? null;

  return (
    <section
      aria-label="Ending verdict and quality journey"
      className="rounded-xl border border-emerald-300/25 bg-emerald-300/[0.05] px-4 py-3"
    >
      {endingVotes ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
          {percentages ? (
            <>
              {endingVotes.sentence ? (
                <span className="font-semibold text-zinc-100">
                  {endingVotes.sentence}
                </span>
              ) : null}
              <span className="text-zinc-300">
                Closed {percent(percentages.closed)}
                {' · '}
                Satisfied {percent(percentages.satisfied)}
                {' · '}
                Worth it {percent(percentages.worthYes)}
              </span>
              <span className="text-xs text-zinc-400">
                {endingVotes.count.toLocaleString()} votes
              </span>
            </>
          ) : (
            <span className="text-zinc-300">
              Ending votes: {endingVotes.count.toLocaleString()} so far — not
              enough votes yet.
            </span>
          )}
          <button
            type="button"
            aria-expanded={voteOpen}
            onClick={() => setVoteOpen((open) => !open)}
            className="btn-underline relative ml-auto text-[13px] font-semibold text-emerald-300 transition hover:text-emerald-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
          >
            {myVote ? 'Your ending vote' : 'Vote on the ending'}{' '}
            <span aria-hidden="true">{voteOpen ? '▴' : '▾'}</span>
          </button>
        </div>
      ) : null}

      {qualityJourney ? (
        <div
          className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm ${
            endingVotes ? 'mt-2 border-t border-white/[0.07] pt-2' : ''
          }`}
        >
          <span className="font-semibold text-zinc-100">Quality journey</span>
          {qualityJourney.sentence ? (
            <span className="text-zinc-300">{qualityJourney.sentence}</span>
          ) : null}
          <span className="flex flex-wrap gap-1" aria-label="Season averages">
            {qualityJourney.seasons.map((season) => (
              <span
                key={season.season}
                className="rounded-md border border-white/[0.09] bg-white/[0.04] px-1.5 py-0.5 text-xs font-semibold text-zinc-400"
                title={
                  season.average === null
                    ? `Season ${season.season}: no rated episodes`
                    : `Season ${season.season} average ${season.average.toFixed(1)}`
                }
              >
                S{season.season}{' '}
                {season.average === null ? (
                  '—'
                ) : (
                  <span style={{ color: spectrumTextColor(season.average) }}>
                    {season.average.toFixed(1)}
                  </span>
                )}
              </span>
            ))}
          </span>
          <span className="text-xs text-zinc-400">
            Based on IMDb ratings for {qualityJourney.ratedEpisodes} of{' '}
            {qualityJourney.totalEpisodes} episodes
          </span>
          {hasEpisodeChart ? (
            <a
              href="#episode-ratings"
              className="btn-underline relative ml-auto text-[13px] font-semibold text-emerald-300 transition hover:text-emerald-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
            >
              See episode ratings
            </a>
          ) : null}
        </div>
      ) : null}

      {voteOpen && endingVotes ? (
        <div className="mt-3 border-t border-white/[0.07] pt-3">
          {authLoading ? (
            <p className="text-sm text-zinc-400">Loading…</p>
          ) : !user ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-zinc-300">
                Log in and mark it as watched to vote on the ending.
              </p>
              <Button
                variant="primary"
                size="sm"
                type="button"
                onClick={() => setLoginOpen(true)}
              >
                Log in
              </Button>
            </div>
          ) : !watched ? (
            <p className="text-sm text-zinc-300">
              Mark it as watched to vote on the ending.
            </p>
          ) : (
            <EndingVoteForm
              tmdbId={tmdbId}
              initialVote={myVoteLoaded ? myVote : undefined}
              onSaved={(summary, vote) => {
                if (summary) {
                  setEndingVotes(summary);
                }
                setMyVote(vote);
                setMyVoteLoaded(true);
              }}
            />
          )}
        </div>
      ) : null}

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        title="Log in to vote on the ending"
        description="Ending votes come from viewers who finished the series. Log in or create an account to add yours."
      />
    </section>
  );
}
