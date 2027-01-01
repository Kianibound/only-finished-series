'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { EndingVoteForm } from '@/components/ending-vote-form';
import { LoginModal } from '@/components/login-modal';
import {
  spectrumColor,
  spectrumTextColor,
} from '@/components/worth-score-badge';
import { Button, buttonClasses } from '@/components/ui';
import type {
  EndingVotesSummary,
  QualityJourney,
} from '@/lib/ending-votes-api';
import {
  changedElsewhere,
  loadEndingVoteState,
  seedEndingVoteSummary,
  useEndingVoteEntry,
} from '@/lib/ending-vote-state';
import { scrollToElementById } from '@/lib/smooth-scroll';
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
 * Own vote + summary come from the shared ending-vote store, the
 * same entry the after-watched modal, the form and the profile
 * panel publish to — no per-surface copy can go stale. The strip
 * seeds the store from the (hour-cached) detail payload, then
 * refetches summary and own vote on mount. If the vote is saved
 * or cleared elsewhere while the dropdown is open (modal vote,
 * unwatch), the dropdown closes; reopening shows the new choices.
 */
type VotePhase = 'closed' | 'opening' | 'open' | 'closing';

const VOTE_ANIMATION_MS = 260;

export function DetailInsightsStrip({
  tmdbId,
  endingVotes: initialEndingVotes,
  qualityJourney,
  hasEpisodeChart,
}: DetailInsightsStripProps) {
  const { user, loading: authLoading } = useCurrentUser();
  const { isWatched } = useWatchedState(user?.id ?? null);
  const entry = useEndingVoteEntry(tmdbId);
  const [phase, setPhase] = useState<VotePhase>('closed');
  const [confirmChange, setConfirmChange] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const phaseRef = useRef<VotePhase>('closed');
  const closeTimerRef = useRef<number | null>(null);
  const savedCloseTimerRef = useRef<number | null>(null);
  const revisionAtOpenRef = useRef(0);

  const endingVotes = entry?.summary ?? initialEndingVotes;
  const myVote = entry?.myVote ?? null;
  const myVoteLoaded = entry?.myVoteLoaded ?? false;
  const watched = user ? isWatched(tmdbId) : false;
  const voteOpen = phase === 'open' || phase === 'opening';

  const setVotePhase = useCallback((next: VotePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const closeVote = useCallback(() => {
    if (phaseRef.current === 'closed' || phaseRef.current === 'closing') {
      return;
    }
    if (savedCloseTimerRef.current !== null) {
      window.clearTimeout(savedCloseTimerRef.current);
      savedCloseTimerRef.current = null;
    }
    setVotePhase('closing');
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    closeTimerRef.current = window.setTimeout(
      () => {
        setVotePhase('closed');
        setConfirmChange(false);
      },
      reducedMotion ? 0 : VOTE_ANIMATION_MS,
    );
  }, [setVotePhase]);

  // Seed, then fresh summary + own vote: bypasses the hour-cached
  // detail payload and any vote changed in another tab/surface.
  const userId = authLoading ? undefined : (user?.id ?? null);
  useEffect(() => {
    seedEndingVoteSummary(tmdbId, initialEndingVotes);
    void loadEndingVoteState(tmdbId, userId, {
      refreshSummary: true,
      refreshMyVote: typeof userId === 'number',
    });
  }, [tmdbId, initialEndingVotes, userId]);

  // Voted via the after-watched modal (or unwatched) while this
  // dropdown was open: close it instead of leaving stale choices
  // behind the modal. Reopening reads the shared vote, so the
  // modal's choices show selected.
  useEffect(() => {
    if (
      entry &&
      (phase === 'open' || phase === 'opening') &&
      changedElsewhere(entry, revisionAtOpenRef.current, 'strip')
    ) {
      closeVote();
    }
  }, [entry, phase, closeVote]);

  useEffect(
    () => () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
      if (savedCloseTimerRef.current !== null) {
        window.clearTimeout(savedCloseTimerRef.current);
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
      closeVote();
      return;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    revisionAtOpenRef.current = entry?.revision ?? 0;
    // Already voted: ask before showing the options again, so an
    // accidental tap never looks like the vote was lost.
    setConfirmChange(Boolean(myVote));
    setVotePhase('opening');
    // Two frames: mount collapsed, then transition to expanded.
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (phaseRef.current === 'opening') {
          setVotePhase('open');
        }
      });
    });
  }

  function handleSaved() {
    // The saved message shows under the form first, then the
    // dropdown closes on its own — no hunting for a close button.
    if (savedCloseTimerRef.current !== null) {
      window.clearTimeout(savedCloseTimerRef.current);
    }
    savedCloseTimerRef.current = window.setTimeout(closeVote, 2200);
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
            <span
              aria-hidden="true"
              className={`inline-block transition-transform duration-[260ms] ease-out motion-reduce:transition-none ${
                voteOpen ? 'rotate-180' : ''
              }`}
            >
              ▾
            </span>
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
              <button
                type="button"
                onClick={() => scrollToElementById('episode-ratings')}
                className={`${buttonClasses('primary', 'xs')} mt-2`}
              >
                See episode ratings
              </button>
            ) : null}
          </div>
          <div className="w-full min-w-0 sm:w-[240px] sm:flex-none">
            <SeasonMiniChart journey={qualityJourney} />
          </div>
        </div>
      ) : null}

      {phase !== 'closed' && endingVotes ? (
        <div
          aria-hidden={phase !== 'open'}
          inert={phase !== 'open'}
          className={`grid transition-[grid-template-rows,opacity] duration-[260ms] ease-out motion-reduce:transition-none ${
            phase === 'open'
              ? 'grid-rows-[1fr] opacity-100'
              : 'grid-rows-[0fr] opacity-0'
          }`}
        >
          <div className="min-h-0 overflow-hidden">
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
                  You have not marked this as watched yet. Mark it as watched
                  first — then you can vote on the ending.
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
                    onClick={closeVote}
                  >
                    Keep my vote
                  </Button>
                </div>
              ) : (
                <EndingVoteForm
                  tmdbId={tmdbId}
                  userId={user.id}
                  origin="strip"
                  onSaved={handleSaved}
                />
              )}
            </div>
          </div>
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
