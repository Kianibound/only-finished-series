'use client';

import { useEffect, useRef, useState } from 'react';
import { EndingVoteForm } from '@/components/ending-vote-form';
import { LoginModal } from '@/components/login-modal';
import {
  spectrumColor,
  spectrumTextColor,
} from '@/components/worth-score-badge';
import { Button, buttonClasses } from '@/components/ui';
import {
  ENDING_VOTE_SAVED_EVENT,
  fetchEndingVoteSummary,
  fetchMyEndingVote,
  type EndingVote,
  type EndingVoteSavedDetail,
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
 * Compact season mini-chart for the Quality journey row: one bar per
 * season, height and colour from the season average (same spectrum
 * as every score on the site). A season with too few rated episodes
 * is an honest hollow stub, never a fake bar. Values ride above the
 * bars; with many seasons the labels shrink instead of wrapping.
 */
function SeasonMiniChart({ journey }: { journey: QualityJourney }) {
  const many = journey.seasons.length > 8;
  return (
    <div
      className="flex min-w-0 items-end gap-1"
      role="img"
      aria-label={`Season averages: ${journey.seasons
        .map((season) =>
          season.average === null
            ? `season ${season.season} not enough ratings`
            : `season ${season.season} ${season.average.toFixed(1)}`,
        )
        .join(', ')}`}
    >
      {journey.seasons.map((season) => (
        <div
          key={season.season}
          className="flex min-w-0 flex-1 flex-col items-center gap-1"
          title={
            season.average === null
              ? `Season ${season.season}: not enough rated episodes yet`
              : `Season ${season.season} average ${season.average.toFixed(1)}`
          }
        >
          <span
            className={`font-bold leading-none ${many ? 'text-[9px]' : 'text-[11px]'}`}
            style={{
              color:
                season.average === null
                  ? '#71717a'
                  : spectrumTextColor(season.average),
            }}
          >
            {season.average === null ? '—' : season.average.toFixed(1)}
          </span>
          <span className="flex h-9 w-full items-end">
            {season.average === null ? (
              <span className="h-1.5 w-full rounded-sm border border-dashed border-zinc-600" />
            ) : (
              <span
                className="w-full rounded-sm"
                style={{
                  height: `${Math.max(12, season.average * 10)}%`,
                  backgroundColor: spectrumColor(season.average),
                }}
              />
            )}
          </span>
          <span
            className={`leading-none text-zinc-400 ${many ? 'text-[9px]' : 'text-[10px]'}`}
          >
            S{season.season}
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * One calm strip in the detail info panel holding both signals —
 * the ending verdict and the quality journey — as two compact rows,
 * not two cards. Absent data (old cache / no ratings) renders
 * nothing for that row; both absent renders no strip at all.
 *
 * The ending-vote summary is refetched on mount and after every
 * save (including saves from the after-watched modal, via
 * ENDING_VOTE_SAVED_EVENT): the detail payload this strip is seeded
 * from is cached for hours, so trusting it alone showed a stale
 * "nobody voted yet" count right after voting.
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
  const [confirmChange, setConfirmChange] = useState(false);
  const [myVote, setMyVote] = useState<EndingVote | null>(null);
  const [myVoteLoaded, setMyVoteLoaded] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  const watched = user ? isWatched(tmdbId) : false;

  // Fresh summary on mount: bypasses the hour-cached detail payload.
  useEffect(() => {
    let cancelled = false;
    fetchEndingVoteSummary(tmdbId)
      .then((summary) => {
        if (!cancelled && summary) {
          setEndingVotes(summary);
        }
      })
      .catch(() => {
        // The seeded summary stays; a failed refresh changes nothing.
      });
    return () => {
      cancelled = true;
    };
  }, [tmdbId]);

  // Saves from anywhere (this form or the after-watched modal)
  // update the strip immediately, without a reload.
  useEffect(() => {
    function onSaved(event: Event) {
      const detail = (event as CustomEvent<EndingVoteSavedDetail>).detail;
      if (detail.tmdbId !== tmdbId) {
        return;
      }
      if (detail.summary) {
        setEndingVotes(detail.summary);
      }
      setMyVote(detail.vote);
      setMyVoteLoaded(true);
    }
    window.addEventListener(ENDING_VOTE_SAVED_EVENT, onSaved);
    return () => window.removeEventListener(ENDING_VOTE_SAVED_EVENT, onSaved);
  }, [tmdbId]);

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

  useEffect(
    () => () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    },
    [],
  );

  if (!endingVotes && !qualityJourney) {
    return null;
  }

  const percentages = endingVotes?.percentages ?? null;

  function toggleVote() {
    if (voteOpen) {
      setVoteOpen(false);
      setConfirmChange(false);
      return;
    }
    // Already voted: ask before showing the options again, so an
    // accidental tap never looks like the vote was lost.
    setConfirmChange(Boolean(myVote));
    setVoteOpen(true);
  }

  function handleSaved() {
    // The saved message shows under the form first, then the card
    // closes on its own — no hunting for a close button.
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      setVoteOpen(false);
      setConfirmChange(false);
    }, 2200);
  }

  return (
    <section
      aria-label="Ending verdict and quality journey"
      className="rounded-xl border border-emerald-300/25 bg-emerald-300/[0.05] px-4 py-3"
    >
      {endingVotes ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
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
                {endingVotes.count.toLocaleString()}{' '}
                {endingVotes.count === 1 ? 'vote' : 'votes'}
              </span>
            </>
          ) : (
            <span className="text-zinc-300">
              {endingVotes.count === 0
                ? 'No ending votes yet — be the first.'
                : `Ending votes: ${endingVotes.count.toLocaleString()} so far — not enough votes yet to show percentages.`}
            </span>
          )}
          <button
            type="button"
            aria-expanded={voteOpen}
            // Until the viewer's own vote loads we cannot know
            // whether opening needs the change confirmation first.
            disabled={Boolean(user) && !myVoteLoaded}
            onClick={toggleVote}
            className={`${buttonClasses('primary', 'xs')} ml-auto`}
          >
            {myVote ? 'Your ending vote' : 'Vote on the ending'}{' '}
            <span aria-hidden="true">{voteOpen ? '▴' : '▾'}</span>
          </button>
        </div>
      ) : null}

      {qualityJourney ? (
        <div
          className={`flex flex-wrap items-center gap-x-5 gap-y-3 ${
            endingVotes ? 'mt-3 border-t border-white/[0.07] pt-3' : ''
          }`}
        >
          <div className="min-w-[220px] flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-emerald-300/90">
              Quality journey
            </p>
            {qualityJourney.sentence ? (
              <p className="mt-1 text-[17px] font-bold leading-snug text-zinc-50">
                {qualityJourney.sentence}
              </p>
            ) : (
              <p className="mt-1 text-[15px] font-semibold leading-snug text-zinc-200">
                Not enough rated episodes yet for a verdict.
              </p>
            )}
            <p className="mt-1 text-xs text-zinc-400">
              Based on IMDb ratings for {qualityJourney.ratedEpisodes} of{' '}
              {qualityJourney.totalEpisodes} episodes
            </p>
            {hasEpisodeChart ? (
              <a
                href="#episode-ratings"
                className={`${buttonClasses('primary', 'xs')} mt-2`}
              >
                See episode ratings
              </a>
            ) : null}
          </div>
          <div className="w-full min-w-0 sm:w-[240px] sm:flex-none">
            <SeasonMiniChart journey={qualityJourney} />
          </div>
        </div>
      ) : null}

      {voteOpen && endingVotes ? (
        <div className="mt-3 border-t border-white/[0.07] pt-3">
          {authLoading ? (
            <p className="text-sm text-zinc-400">Loading…</p>
          ) : !user ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm font-bold text-sky-200">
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
            <p
              role="status"
              className="rounded-lg border border-sky-300/50 bg-sky-300/10 px-3 py-2.5 text-[15px] font-extrabold leading-6 text-sky-100"
            >
              You have not marked this as watched yet. Mark it as watched first
              — then you can vote on the ending.
            </p>
          ) : confirmChange && myVote ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-[15px] font-bold text-zinc-100">
                You already voted — change it?
              </p>
              <Button
                variant="primary"
                size="sm"
                type="button"
                onClick={() => setConfirmChange(false)}
              >
                Yes, change my vote
              </Button>
              <Button
                variant="ghost"
                size="sm"
                type="button"
                onClick={() => {
                  setVoteOpen(false);
                  setConfirmChange(false);
                }}
              >
                Keep my vote
              </Button>
            </div>
          ) : (
            <EndingVoteForm
              tmdbId={tmdbId}
              initialVote={myVoteLoaded ? myVote : undefined}
              onSaved={handleSaved}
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
