import type { EndingVote, EndingVotesSummary } from './ending-votes-api';

/**
 * Pure state transitions for the shared ending-vote store
 * (ending-vote-state.ts wraps these with listeners and fetching).
 *
 * One entry per series is the single source of truth for the
 * viewer's own vote and the public summary, shared by the detail
 * strip dropdown, the after-watched modal, the vote form and the
 * profile panel. No surface keeps its own copy: a save or an
 * unwatch anywhere publishes here and every surface re-renders
 * from the same entry.
 *
 * `revision` bumps on every save/clear and `lastChangeOrigin`
 * names the surface that caused it, so a surface can tell "my own
 * save" (show the saved message, close gently) from "saved
 * somewhere else" (close the open dropdown; reopening shows the
 * new choices because the form always initialises from here).
 */
export interface EndingVoteEntry {
  summary: EndingVotesSummary | null;
  myVote: EndingVote | null;
  /** True once /me was fetched (or a save/clear settled it). */
  myVoteLoaded: boolean;
  /** Whose vote `myVote` is; a different viewer resets it. */
  userId: number | null;
  revision: number;
  lastChangeOrigin: string | null;
}

export function emptyEndingVoteEntry(
  seedSummary: EndingVotesSummary | null = null,
): EndingVoteEntry {
  return {
    summary: seedSummary,
    myVote: null,
    myVoteLoaded: false,
    userId: null,
    revision: 0,
    lastChangeOrigin: null,
  };
}

/** Seed from the (hour-cached) detail payload only if nothing fresher exists. */
export function applySeedSummary(
  entry: EndingVoteEntry | undefined,
  seedSummary: EndingVotesSummary | null,
): EndingVoteEntry {
  return entry ?? emptyEndingVoteEntry(seedSummary);
}

export function applySummary(
  entry: EndingVoteEntry,
  summary: EndingVotesSummary | null,
): EndingVoteEntry {
  return summary ? { ...entry, summary } : entry;
}

/**
 * Point the entry at a viewer. `null` means logged out: the
 * previous viewer's vote must never show as "your vote".
 * `undefined` means auth is still loading: leave everything alone.
 */
export function applyViewer(
  entry: EndingVoteEntry,
  userId: number | null | undefined,
): EndingVoteEntry {
  if (userId === undefined || entry.userId === userId) {
    return entry;
  }
  return { ...entry, userId, myVote: null, myVoteLoaded: false };
}

export function applyMyVote(
  entry: EndingVoteEntry,
  userId: number,
  vote: EndingVote | null,
): EndingVoteEntry {
  return { ...entry, userId, myVote: vote, myVoteLoaded: true };
}

/**
 * A failed /me fetch settles the loading state (the form still
 * works) but never erases a vote we already know about.
 */
export function applyMyVoteLoadFailed(
  entry: EndingVoteEntry,
  userId: number,
): EndingVoteEntry {
  if (entry.userId === userId && entry.myVoteLoaded) {
    return entry;
  }
  return { ...entry, userId, myVote: null, myVoteLoaded: true };
}

export function applySavedVote(
  entry: EndingVoteEntry,
  userId: number,
  vote: EndingVote,
  summary: EndingVotesSummary | null,
  origin: string,
): EndingVoteEntry {
  return {
    ...entry,
    summary: summary ?? entry.summary,
    myVote: vote,
    myVoteLoaded: true,
    userId,
    revision: entry.revision + 1,
    lastChangeOrigin: origin,
  };
}

/**
 * Unwatching deletes the ending vote on the backend, so the UI
 * drops it immediately. The summary count decrements optimistically
 * only when we know a vote existed; percentages/sentence clear if
 * the count falls below the display threshold, otherwise they are
 * replaced by the background summary refetch the store fires.
 */
export function applyClearedVote(
  entry: EndingVoteEntry,
  userId: number,
  origin: string,
): EndingVoteEntry {
  let summary = entry.summary;
  if (summary && entry.myVote && summary.count > 0) {
    const count = summary.count - 1;
    summary =
      count < summary.threshold
        ? { ...summary, count, percentages: null, sentence: null }
        : { ...summary, count };
  }
  return {
    ...entry,
    summary,
    myVote: null,
    myVoteLoaded: true,
    userId,
    revision: entry.revision + 1,
    lastChangeOrigin: origin,
  };
}

/**
 * True when the entry changed since `seenRevision` because of a
 * surface other than `ownOrigin` — e.g. the strip dropdown is open
 * and the vote was saved from the after-watched modal, so the
 * dropdown closes instead of showing stale choices.
 */
export function changedElsewhere(
  entry: EndingVoteEntry,
  seenRevision: number,
  ownOrigin: string,
): boolean {
  return entry.revision > seenRevision && entry.lastChangeOrigin !== ownOrigin;
}
