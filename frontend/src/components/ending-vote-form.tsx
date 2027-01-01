'use client';

import { useEffect, useRef, useState } from 'react';
import { ChoiceChips } from '@/components/choice-chips';
import { Button } from '@/components/ui';
import { ApiError } from '@/lib/api-client';
import type {
  EndingKind,
  EndingSatisfaction,
  EndingVote,
  EndingVotesSummary,
  EndingWorthIt,
} from '@/lib/ending-votes-api';
import {
  changedElsewhere,
  loadEndingVoteState,
  saveEndingVoteAndPublish,
  useEndingVoteEntry,
} from '@/lib/ending-vote-state';

interface EndingVoteFormProps {
  tmdbId: number;
  userId: number;
  /**
   * Which surface this form lives on ('strip', 'watched-modal').
   * Saves publish with this origin so other surfaces can react —
   * e.g. the strip dropdown closes when the modal saves.
   */
  origin: string;
  onSaved?: (summary: EndingVotesSummary | null, vote: EndingVote) => void;
  /** Optional Skip action (watched-flow prompt); never blocks marking watched. */
  onSkip?: () => void;
}

const ENDING_OPTIONS: readonly { value: EndingKind; label: string }[] = [
  { value: 'CLOSED', label: 'Closed' },
  { value: 'OPEN', label: 'Open' },
  { value: 'UNFINISHED', label: 'Unfinished' },
];

const SATISFACTION_OPTIONS: readonly {
  value: EndingSatisfaction;
  label: string;
}[] = [
  { value: 'SATISFIED', label: 'Yes' },
  { value: 'MIXED', label: 'Mixed' },
  { value: 'UNSATISFIED', label: 'No' },
];

const WORTH_OPTIONS: readonly { value: EndingWorthIt; label: string }[] = [
  { value: 'YES', label: 'Yes' },
  { value: 'MAYBE', label: 'Maybe' },
  { value: 'NO', label: 'No' },
];

/**
 * The three ending questions, shared by the detail strip dropdown
 * and the optional after-watched modal — identical layout in both.
 *
 * The draft always initialises from the shared store's own-vote
 * (never a per-surface copy), and if the vote changes elsewhere
 * while this form is mounted the draft follows it. Result messages
 * render under the form — never an alert or toast (notifications
 * standard).
 */
export function EndingVoteForm({
  tmdbId,
  userId,
  origin,
  onSaved,
  onSkip,
}: EndingVoteFormProps) {
  const entry = useEndingVoteEntry(tmdbId);
  const [ending, setEnding] = useState<EndingKind | null>(
    entry?.myVote?.ending ?? null,
  );
  const [satisfaction, setSatisfaction] = useState<EndingSatisfaction | null>(
    entry?.myVote?.satisfaction ?? null,
  );
  const [worthIt, setWorthIt] = useState<EndingWorthIt | null>(
    entry?.myVote?.worthIt ?? null,
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);
  // Draft is only trustworthy once the store's own-vote has loaded.
  const draftReadyRef = useRef(Boolean(entry?.myVoteLoaded));
  const seenRevisionRef = useRef(entry?.revision ?? 0);

  // Fill the store if this surface mounted before anyone loaded it.
  useEffect(() => {
    void loadEndingVoteState(tmdbId, userId);
  }, [tmdbId, userId]);

  useEffect(() => {
    if (!entry) {
      return;
    }
    if (!draftReadyRef.current && entry.myVoteLoaded) {
      draftReadyRef.current = true;
      seenRevisionRef.current = entry.revision;
      setEnding(entry.myVote?.ending ?? null);
      setSatisfaction(entry.myVote?.satisfaction ?? null);
      setWorthIt(entry.myVote?.worthIt ?? null);
      return;
    }
    // Saved or cleared on another surface: follow the shared vote
    // instead of keeping stale choices on screen.
    if (changedElsewhere(entry, seenRevisionRef.current, origin)) {
      setEnding(entry.myVote?.ending ?? null);
      setSatisfaction(entry.myVote?.satisfaction ?? null);
      setWorthIt(entry.myVote?.worthIt ?? null);
      setMessage(null);
    }
    seenRevisionRef.current = entry.revision;
  }, [entry, origin]);

  async function handleSave() {
    if (!ending || !satisfaction || !worthIt) {
      setMessage({
        tone: 'error',
        text: 'Answer all three questions, then save.',
      });
      return;
    }

    const vote: EndingVote = { ending, satisfaction, worthIt };
    setSaving(true);
    setMessage(null);

    try {
      const summary = await saveEndingVoteAndPublish(
        tmdbId,
        userId,
        vote,
        origin,
      );
      setMessage({
        tone: 'ok',
        text: summary
          ? `Your vote is saved and counted — ${summary.count} ${summary.count === 1 ? 'vote' : 'votes'} so far. You can change it any time.`
          : 'Your vote is saved. You can change it any time.',
      });
      onSaved?.(summary, vote);
    } catch (error) {
      setMessage({
        tone: 'error',
        text:
          error instanceof ApiError && error.status === 403
            ? 'Mark it as watched to vote on the ending.'
            : 'Could not save your vote. Nothing was lost — try again.',
      });
    } finally {
      setSaving(false);
    }
  }

  const loadingVote = !entry?.myVoteLoaded;
  const busy = loadingVote || saving;

  return (
    <div>
      <div className="flex flex-col gap-4">
        <div className="grid items-center gap-1.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
          <p className="text-[13px] font-semibold text-zinc-200">
            How does it end?
          </p>
          <ChoiceChips
            label="How does it end?"
            options={ENDING_OPTIONS}
            value={ending}
            onChange={setEnding}
            disabled={busy}
            layout="equal"
          />
        </div>
        <div className="grid items-center gap-1.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
          <p className="text-[13px] font-semibold text-zinc-200">
            Satisfied with the ending?
          </p>
          <ChoiceChips
            label="Satisfied with the ending?"
            options={SATISFACTION_OPTIONS}
            value={satisfaction}
            onChange={setSatisfaction}
            disabled={busy}
            layout="equal"
          />
        </div>
        <div className="grid items-center gap-1.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
          <p className="text-[13px] font-semibold text-zinc-200">
            Was the journey worth it?
          </p>
          <ChoiceChips
            label="Was the journey worth it?"
            options={WORTH_OPTIONS}
            value={worthIt}
            onChange={setWorthIt}
            disabled={busy}
            layout="equal"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <Button
          variant="primary"
          size="sm"
          type="button"
          disabled={busy}
          onClick={() => void handleSave()}
        >
          {saving ? 'Saving…' : loadingVote ? 'Loading…' : 'Save vote'}
        </Button>
        {onSkip ? (
          <Button
            variant="ghost"
            size="sm"
            type="button"
            disabled={saving}
            onClick={onSkip}
          >
            Skip
          </Button>
        ) : null}
        <span className="text-xs text-zinc-400">
          No spoilers, numbers only.
        </span>
      </div>

      {message ? (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={`mt-3 rounded-lg border px-3 py-2 text-sm font-bold leading-6 ${
            message.tone === 'error'
              ? 'border-red-400/40 bg-red-400/10 text-red-200'
              : 'border-emerald-300/50 bg-emerald-300/10 text-emerald-100'
          }`}
        >
          {message.tone === 'ok' ? '✓ ' : ''}
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
