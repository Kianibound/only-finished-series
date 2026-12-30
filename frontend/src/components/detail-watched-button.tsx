'use client';

import { useState } from 'react';
import { EndingVoteForm } from '@/components/ending-vote-form';
import { WatchedButton } from '@/components/watched-button';
import { fetchMyEndingVote } from '@/lib/ending-votes-api';

/**
 * Detail-page watched button plus the optional ending-vote step:
 * after marking watched succeeds (and only then), a small dismissible
 * prompt offers the three ending questions with Skip. It never
 * blocks or delays marking watched, shows once per marking, and
 * stays away when the viewer already voted. Cards keep the plain
 * shared WatchedButton — the prompt lives on the detail page only.
 */
export function DetailWatchedButton({ tmdbId }: { tmdbId: number }) {
  const [promptOpen, setPromptOpen] = useState(false);

  async function handleWatched() {
    try {
      const vote = await fetchMyEndingVote(tmdbId);
      if (!vote) {
        setPromptOpen(true);
      }
    } catch {
      // Best-effort: if the check fails, still offer the vote —
      // the form itself reports any save problem under the form.
      setPromptOpen(true);
    }
  }

  return (
    <>
      <WatchedButton
        tmdbId={tmdbId}
        variant="detail"
        showFlag={false}
        onWatched={() => void handleWatched()}
      />

      {promptOpen ? (
        <div
          className="modal-overlay modal-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setPromptOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Vote on the ending"
            className="modal-panel modal-in w-full max-w-[560px] p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 className="text-xl font-extrabold tracking-tight text-zinc-100">
              You finished it — how was the ending?
            </h3>
            <p className="mt-2 text-sm leading-6 text-zinc-400">
              Three quick answers help the next viewer decide. Optional, no
              spoilers.
            </p>
            <div className="mt-5">
              <EndingVoteForm
                tmdbId={tmdbId}
                initialVote={null}
                onSkip={() => setPromptOpen(false)}
                onSaved={() => {
                  window.setTimeout(() => setPromptOpen(false), 900);
                }}
              />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
