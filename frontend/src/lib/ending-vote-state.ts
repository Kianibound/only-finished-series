import { useSyncExternalStore } from 'react';
import {
  fetchEndingVoteSummary,
  fetchMyEndingVote,
  saveEndingVote,
  type EndingVote,
  type EndingVotesSummary,
} from './ending-votes-api';
import {
  applyClearedVote,
  applyMyVote,
  applyMyVoteLoadFailed,
  applySavedVote,
  applySeedSummary,
  applySummary,
  applyViewer,
  emptyEndingVoteEntry,
  type EndingVoteEntry,
} from './ending-vote-store-core';

export type { EndingVoteEntry } from './ending-vote-store-core';
export { changedElsewhere } from './ending-vote-store-core';

/**
 * Shared ending-vote store, same module-level pattern as
 * watched-state / watchlist-state. Every surface (detail strip
 * dropdown, after-watched modal, vote form, profile panel via
 * unwatch) reads and publishes through here, so the viewer's own
 * vote and the summary can never diverge between surfaces.
 */
const entries = new Map<number, EndingVoteEntry>();
const listeners = new Set<() => void>();
const inflightLoads = new Map<string, Promise<EndingVoteEntry>>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function publish(tmdbId: number, next: EndingVoteEntry): EndingVoteEntry {
  if (entries.get(tmdbId) !== next) {
    entries.set(tmdbId, next);
    emit();
  }
  return next;
}

function current(tmdbId: number): EndingVoteEntry {
  return entries.get(tmdbId) ?? emptyEndingVoteEntry();
}

export function getEndingVoteEntry(
  tmdbId: number,
): EndingVoteEntry | undefined {
  return entries.get(tmdbId);
}

/** Seed from the detail payload; a fresher entry always wins. */
export function seedEndingVoteSummary(
  tmdbId: number,
  summary: EndingVotesSummary | null,
): void {
  publish(tmdbId, applySeedSummary(entries.get(tmdbId), summary));
}

export function useEndingVoteEntry(tmdbId: number): EndingVoteEntry | null {
  return useSyncExternalStore(
    (onStoreChange) => {
      listeners.add(onStoreChange);
      return () => {
        listeners.delete(onStoreChange);
      };
    },
    () => entries.get(tmdbId) ?? null,
    () => null,
  );
}

interface LoadOptions {
  /** Refetch the public summary (detail strip mount). */
  refreshSummary?: boolean;
  /** Refetch /me even when already loaded (strip mount, modal decision). */
  refreshMyVote?: boolean;
}

/**
 * Load summary and/or the viewer's vote into the store.
 * `userId` undefined = auth still loading (leave myVote alone),
 * null = logged out (clear any previous viewer's vote).
 * Concurrent identical loads share one request pair, and a load
 * that resolves after a save/clear never overwrites the newer
 * state (revision guard).
 */
export function loadEndingVoteState(
  tmdbId: number,
  userId: number | null | undefined,
  options: LoadOptions = {},
): Promise<EndingVoteEntry> {
  publish(tmdbId, applyViewer(current(tmdbId), userId));
  const entry = current(tmdbId);

  const wantSummary = Boolean(options.refreshSummary);
  const wantMyVote =
    typeof userId === 'number' &&
    (Boolean(options.refreshMyVote) || !entry.myVoteLoaded);

  if (!wantSummary && !wantMyVote) {
    return Promise.resolve(entry);
  }

  const key = `${tmdbId}:${userId ?? 'anon'}:${wantSummary}:${wantMyVote}`;
  const inflight = inflightLoads.get(key);
  if (inflight) {
    return inflight;
  }

  const startRevision = entry.revision;
  const load = (async (): Promise<EndingVoteEntry> => {
    const [summaryResult, myVoteResult] = await Promise.allSettled([
      wantSummary
        ? fetchEndingVoteSummary(tmdbId)
        : Promise.resolve<EndingVotesSummary | null>(null),
      wantMyVote && typeof userId === 'number'
        ? fetchMyEndingVote(tmdbId)
        : Promise.resolve<EndingVote | null>(null),
    ]);

    // A save or unwatch landed while fetching: its state is newer
    // than anything this load can return.
    if (current(tmdbId).revision !== startRevision) {
      return current(tmdbId);
    }

    let next = current(tmdbId);
    if (wantSummary && summaryResult.status === 'fulfilled') {
      next = applySummary(next, summaryResult.value);
    }
    if (wantMyVote && typeof userId === 'number') {
      next =
        myVoteResult.status === 'fulfilled'
          ? applyMyVote(next, userId, myVoteResult.value)
          : applyMyVoteLoadFailed(next, userId);
    }
    return publish(tmdbId, next);
  })().finally(() => {
    inflightLoads.delete(key);
  });

  inflightLoads.set(key, load);
  return load;
}

/**
 * Save through the API and publish to every surface at once.
 * `origin` names the saving surface ('strip', 'watched-modal', …)
 * so other open surfaces can react (the strip dropdown closes).
 */
export async function saveEndingVoteAndPublish(
  tmdbId: number,
  userId: number,
  vote: EndingVote,
  origin: string,
): Promise<EndingVotesSummary | null> {
  const summary = await saveEndingVote(tmdbId, vote);
  publish(
    tmdbId,
    applySavedVote(current(tmdbId), userId, vote, summary, origin),
  );
  return summary;
}

/**
 * Unwatch removed the vote on the backend: drop it from UI state
 * immediately (optimistic summary decrement in the core), then
 * refetch the summary so percentages/sentence match the server.
 * The refetch is revision-guarded so a quick re-watch + re-vote
 * is never overwritten by it.
 */
export function clearEndingVote(tmdbId: number, userId: number): void {
  const cleared = publish(
    tmdbId,
    applyClearedVote(current(tmdbId), userId, 'unwatch'),
  );
  const revision = cleared.revision;
  fetchEndingVoteSummary(tmdbId)
    .then((summary) => {
      if (summary && current(tmdbId).revision === revision) {
        publish(tmdbId, applySummary(current(tmdbId), summary));
      }
    })
    .catch(() => {
      // The optimistic state stands; the next strip mount refetches.
    });
}
