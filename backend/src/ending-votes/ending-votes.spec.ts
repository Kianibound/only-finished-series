import { describe, expect, it } from 'vitest';
import { summarizeEndingVotes, type EndingVoteGroupRow } from './ending-votes';

function row(
  ending: EndingVoteGroupRow['ending'],
  satisfaction: EndingVoteGroupRow['satisfaction'],
  worthIt: EndingVoteGroupRow['worthIt'],
  votes: number,
): EndingVoteGroupRow {
  return { ending, satisfaction, worthIt, _count: { _all: votes } };
}

describe('summarizeEndingVotes', () => {
  it('hides percentages and sentence below the 10-vote threshold', () => {
    const summary = summarizeEndingVotes([
      row('CLOSED', 'SATISFIED', 'YES', 9),
    ]);

    expect(summary).toEqual({
      count: 9,
      threshold: 10,
      percentages: null,
      sentence: null,
    });
  });

  it('reports an empty summary with no votes', () => {
    expect(summarizeEndingVotes([])).toEqual({
      count: 0,
      threshold: 10,
      percentages: null,
      sentence: null,
    });
  });

  it('shows percentages and the majority sentence at the threshold', () => {
    const summary = summarizeEndingVotes([
      row('CLOSED', 'SATISFIED', 'YES', 7),
      row('OPEN', 'MIXED', 'MAYBE', 2),
      row('UNFINISHED', 'UNSATISFIED', 'NO', 1),
    ]);

    expect(summary.count).toBe(10);
    expect(summary.percentages).toEqual({
      closed: 70,
      open: 20,
      unfinished: 10,
      satisfied: 70,
      mixed: 20,
      unsatisfied: 10,
      worthYes: 70,
      worthMaybe: 20,
      worthNo: 10,
    });
    expect(summary.sentence).toBe(
      'Most viewers say the ending is closed, satisfying, and the journey was worth it.',
    );
  });

  it('rounds percentages per trio to roughly 100', () => {
    const summary = summarizeEndingVotes([
      row('CLOSED', 'SATISFIED', 'YES', 1),
      row('OPEN', 'MIXED', 'MAYBE', 1),
      row('UNFINISHED', 'UNSATISFIED', 'NO', 1),
      row('CLOSED', 'SATISFIED', 'YES', 8),
    ]);

    // 9/11 = 82%, 1/11 = 9% twice -> trio sums to 100.
    expect(summary.percentages?.closed).toBe(82);
    expect(summary.percentages?.open).toBe(9);
    expect(summary.percentages?.unfinished).toBe(9);
  });

  it('names split questions honestly instead of inventing a majority', () => {
    const summary = summarizeEndingVotes([
      row('CLOSED', 'SATISFIED', 'YES', 4),
      row('OPEN', 'SATISFIED', 'YES', 3),
      row('UNFINISHED', 'SATISFIED', 'YES', 3),
    ]);

    expect(summary.sentence).toBe(
      'Most viewers say it is satisfying, and the journey was worth it. Viewers are split on the ending.',
    );
  });

  it('combines all split topics into one sentence', () => {
    const summary = summarizeEndingVotes([
      row('CLOSED', 'SATISFIED', 'YES', 4),
      row('OPEN', 'MIXED', 'MAYBE', 3),
      row('UNFINISHED', 'UNSATISFIED', 'NO', 3),
    ]);

    expect(summary.sentence).toBe(
      'Viewers are split on the ending, how satisfying it is, and whether the journey was worth it.',
    );
  });

  it('treats an exact 50/50 tie as split, not a majority', () => {
    const summary = summarizeEndingVotes([
      row('CLOSED', 'SATISFIED', 'YES', 5),
      row('OPEN', 'SATISFIED', 'YES', 5),
    ]);

    expect(summary.sentence).toContain('Viewers are split on the ending.');
  });

  it('words mixed and negative majorities plainly', () => {
    const summary = summarizeEndingVotes([
      row('UNFINISHED', 'UNSATISFIED', 'NO', 8),
      row('CLOSED', 'MIXED', 'MAYBE', 2),
    ]);

    expect(summary.sentence).toBe(
      'Most viewers say the ending is unfinished, unsatisfying, and the journey was not worth it.',
    );

    const mixed = summarizeEndingVotes([
      row('OPEN', 'MIXED', 'MAYBE', 6),
      row('CLOSED', 'SATISFIED', 'YES', 4),
    ]);

    expect(mixed.sentence).toBe(
      'Most viewers say the ending is open, mixed, and the journey might be worth it.',
    );
  });
});
