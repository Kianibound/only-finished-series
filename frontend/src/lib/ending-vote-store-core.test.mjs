import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyClearedVote,
  applyMyVote,
  applySavedVote,
  applySeedSummary,
  applyViewer,
  changedElsewhere,
  emptyEndingVoteEntry,
} from './ending-vote-store-core.ts';
// Plain .mjs on purpose: tsconfig includes **/*.mts, and the
// explicit .ts import Node needs would fail typecheck there.
// Run with: node --test src/lib/ending-vote-store-core.test.mjs
// (frontend has no test runner; Node's built-in one covers the
// pure sync transitions without a new dependency.)

const vote = {
  ending: 'CLOSED',
  satisfaction: 'SATISFIED',
  worthIt: 'YES',
};

const summary = {
  count: 12,
  threshold: 10,
  percentages: {
    closed: 80,
    open: 10,
    unfinished: 10,
    satisfied: 70,
    mixed: 20,
    unsatisfied: 10,
    worthYes: 90,
    worthMaybe: 5,
    worthNo: 5,
  },
  sentence: 'Most viewers got a closed ending.',
};

test('seed never overwrites a fresher entry', () => {
  const fresh = applyMyVote(emptyEndingVoteEntry(summary), 7, vote);
  assert.equal(applySeedSummary(fresh, null), fresh);
  assert.equal(applySeedSummary(undefined, summary).summary, summary);
});

test('modal save while dropdown open reads as changed elsewhere', () => {
  const opened = applyMyVote(emptyEndingVoteEntry(summary), 7, null);
  const saved = applySavedVote(opened, 7, vote, summary, 'watched-modal');
  // Strip opened at opened.revision: external save closes it, and
  // the reopened form initialises from saved.myVote.
  assert.equal(changedElsewhere(saved, opened.revision, 'strip'), true);
  assert.deepEqual(saved.myVote, vote);
  // The saving surface itself does not treat it as external.
  assert.equal(
    changedElsewhere(saved, opened.revision, 'watched-modal'),
    false,
  );
  // No change since open: dropdown stays.
  assert.equal(changedElsewhere(opened, opened.revision, 'strip'), false);
});

test('unwatch clears own vote and decrements the summary', () => {
  const voted = applySavedVote(
    emptyEndingVoteEntry(summary),
    7,
    vote,
    summary,
    'strip',
  );
  const cleared = applyClearedVote(voted, 7, 'unwatch');
  assert.equal(cleared.myVote, null);
  assert.equal(cleared.myVoteLoaded, true);
  assert.equal(cleared.summary?.count, 11);
  assert.equal(changedElsewhere(cleared, voted.revision, 'strip'), true);
});

test('unwatch below threshold clears percentages and sentence', () => {
  const atThreshold = { ...summary, count: 10 };
  const voted = applySavedVote(
    emptyEndingVoteEntry(atThreshold),
    7,
    vote,
    atThreshold,
    'strip',
  );
  const cleared = applyClearedVote(voted, 7, 'unwatch');
  assert.equal(cleared.summary?.count, 9);
  assert.equal(cleared.summary?.percentages, null);
  assert.equal(cleared.summary?.sentence, null);
});

test('unwatch without a known vote does not invent a decrement', () => {
  const entry = applyMyVote(emptyEndingVoteEntry(summary), 7, null);
  const cleared = applyClearedVote(entry, 7, 'unwatch');
  assert.equal(cleared.summary?.count, 12);
});

test('viewer switch and logout reset the previous vote', () => {
  const voted = applyMyVote(emptyEndingVoteEntry(summary), 7, vote);
  const other = applyViewer(voted, 8);
  assert.equal(other.myVote, null);
  assert.equal(other.myVoteLoaded, false);
  const loggedOut = applyViewer(voted, null);
  assert.equal(loggedOut.myVote, null);
  // Auth still loading: untouched.
  assert.equal(applyViewer(voted, undefined), voted);
  assert.equal(applyViewer(voted, 7), voted);
});
