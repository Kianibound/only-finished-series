'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { EndingVoteForm } from '@/components/ending-vote-form';
import { WatchedButton } from '@/components/watched-button';
import { loadEndingVoteState } from '@/lib/ending-vote-state';
import { useCurrentUser } from '@/lib/use-current-user';

/**
 * Detail-page watched button plus the optional ending-vote step:
 * after marking watched succeeds (and only then), a small dismissible
 * prompt offers the three ending questions with Skip. It never
 * blocks or delays marking watched, shows once per marking, and
 * stays away when the viewer already voted. Cards keep the plain
 * shared WatchedButton — the prompt lives on the detail page only.
 *
 * The already-voted check and the form both go through the shared
 * ending-vote store, so voting here immediately updates the strip
 * (and closes its dropdown if it was open behind the modal).
 */
export function DetailWatchedButton({ tmdbId }: { tmdbId: number }) {
  const { user } = useCurrentUser();
  const [promptOpen, setPromptOpen] = useState(false);

  async function handleWatched() {
    if (!user) {
      return;
    }
    try {
      const entry = await loadEndingVoteState(tmdbId, user.id, {
        refreshMyVote: true,
      });
      if (!entry.myVote) {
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

      {promptOpen && user
        ? createPortal(
            <div
              className="modal-overlay modal-fade-in fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-4"
              onClick={() => setPromptOpen(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Vote on the ending"
                className="modal-panel modal-in max-h-[calc(100dvh-2rem)] w-full max-w-[560px] overflow-y-auto p-5 sm:p-6"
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
                    userId={user.id}
                    origin="watched-modal"
                    onSkip={() => setPromptOpen(false)}
                    onSaved={() => {
                      // Saved message first, then close. The strip
                      // updates (and its dropdown closes) via the
                      // shared ending-vote store.
                      window.setTimeout(() => setPromptOpen(false), 2200);
                    }}
                  />
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
