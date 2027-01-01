'use client';

import { useEffect, useState } from 'react';
import { ChoiceChips } from '@/components/choice-chips';
import { Button } from '@/components/ui';
import { ApiError } from '@/lib/api-client';
import {
  fetchMyEndingVote,
  saveEndingVote,
  type EndingKind,
  type EndingSatisfaction,
  type EndingVote,
  type EndingVotesSummary,
  type EndingWorthIt,
} from '@/lib/ending-votes-api';

interface EndingVoteFormProps {
  tmdbId: number;
  /** Prefilled vote when the parent already loaded it; undefined = load /me here. */
  initialVote?: EndingVote | null;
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
 * The three ending questions, shared by the detail strip and the
 * optional after-watched prompt. Result messages render under the
 * form — never an alert or toast (notifications standard).
 */
export function EndingVoteForm({
  tmdbId,
  initialVote,
  onSaved,
  onSkip,
}: EndingVoteFormProps) {
  const [ending, setEnding] = useState<EndingKind | null>(
    initialVote?.ending ?? null,
  );
  const [satisfaction, setSatisfaction] = useState<EndingSatisfaction | null>(
    initialVote?.satisfaction ?? null,
  );
  const [worthIt, setWorthIt] = useState<EndingWorthIt | null>(
    initialVote?.worthIt ?? null,
  );
  const [loadingVote, setLoadingVote] = useState(initialVote === undefined);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (initialVote !== undefined) {
      return;
    }

    let cancelled = false;
    fetchMyEndingVote(tmdbId)
      .then((vote) => {
        if (cancelled || !vote) {
          return;
        }
        setEnding(vote.ending);
        setSatisfaction(vote.satisfaction);
        setWorthIt(vote.worthIt);
      })
      .catch(() => {
        // Prefill is best-effort; the form still works without it.
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingVote(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [tmdbId, initialVote]);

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
      const summary = await saveEndingVote(tmdbId, vote);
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

  const busy = loadingVote || saving;

  return (
    <div>
      <div className="grid gap-3.5 sm:grid-cols-3">
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-zinc-200">
            How does it end?
          </p>
          <ChoiceChips
            label="How does it end?"
            options={ENDING_OPTIONS}
            value={ending}
            onChange={setEnding}
            disabled={busy}
          />
        </div>
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-zinc-200">
            Satisfied with the ending?
          </p>
          <ChoiceChips
            label="Satisfied with the ending?"
            options={SATISFACTION_OPTIONS}
            value={satisfaction}
            onChange={setSatisfaction}
            disabled={busy}
          />
        </div>
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-zinc-200">
            Was the journey worth it?
          </p>
          <ChoiceChips
            label="Was the journey worth it?"
            options={WORTH_OPTIONS}
            value={worthIt}
            onChange={setWorthIt}
            disabled={busy}
          />
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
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
