import { describe, expect, it } from 'vitest';
import {
  maxEpisodeCount,
  PLAN_BUDGETS,
  planRankScore,
  planRuntime,
  planSchedule,
  rankPlanCandidates,
} from './time-planner';

describe('time planner budgets', () => {
  it('defines weekend/week/month budgets', () => {
    expect(PLAN_BUDGETS.weekend).toEqual({
      days: 2,
      episodesPerDay: 6,
      episodeBudget: 12,
    });
    expect(PLAN_BUDGETS.week).toEqual({
      days: 7,
      episodesPerDay: 4,
      episodeBudget: 28,
    });
    expect(PLAN_BUDGETS.month).toEqual({
      days: 30,
      episodesPerDay: 3,
      episodeBudget: 90,
    });
  });

  it('caps candidates at floor(budget * 1.15)', () => {
    expect(maxEpisodeCount(12)).toBe(13);
    expect(maxEpisodeCount(28)).toBe(32);
    expect(maxEpisodeCount(90)).toBe(103);
  });
});

describe('planRankScore / rankPlanCandidates', () => {
  it('does not penalize a series that fills at least 55% of the window', () => {
    // 7/12 = 0.58 fit: no penalty.
    expect(planRankScore(8.5, 7, 12)).toBe(8.5);
    // Overshooting the budget is not penalized either.
    expect(planRankScore(8.5, 13, 12)).toBe(8.5);
  });

  it('penalizes a series much shorter than the window', () => {
    // 4/90 fit: penalty 1.2 * (0.55 - 0.044) = 0.607.
    expect(planRankScore(9.0, 4, 90)).toBeCloseTo(8.393, 3);
  });

  it('lets a full-window series outrank a slightly better short one', () => {
    const ranked = rankPlanCandidates(
      [
        { title: 'Short Gem', episodeCount: 4, worthScore: 9.0 },
        { title: 'Month Filler', episodeCount: 80, worthScore: 8.6 },
        { title: 'Also Short', episodeCount: 6, worthScore: 8.8 },
        { title: 'Decent Fit', episodeCount: 60, worthScore: 8.3 },
      ],
      90,
    );

    expect(ranked.map((item) => item.title)).toEqual([
      'Month Filler',
      'Short Gem',
      'Decent Fit',
    ]);
  });

  it('breaks ties by worthScore, then title', () => {
    const ranked = rankPlanCandidates(
      [
        { title: 'Beta', episodeCount: 12, worthScore: 8.5 },
        { title: 'Alpha', episodeCount: 12, worthScore: 8.5 },
        { title: 'Gamma', episodeCount: 6, worthScore: 8.5 },
      ],
      12,
    );

    // Gamma: fit 0.5, penalty 1.2 * 0.05 = 0.06 -> last.
    expect(ranked.map((item) => item.title)).toEqual([
      'Alpha',
      'Beta',
      'Gamma',
    ]);
  });

  it('never pads: fewer candidates means fewer items', () => {
    expect(rankPlanCandidates([], 12)).toEqual([]);
    expect(
      rankPlanCandidates(
        [{ title: 'Only One', episodeCount: 10, worthScore: 8.0 }],
        12,
      ),
    ).toHaveLength(1);
  });
});

describe('planRuntime', () => {
  it('multiplies the known episode runtime', () => {
    expect(planRuntime(13, 50)).toEqual({
      totalRuntimeMinutes: 650,
      runtimeEstimated: false,
    });
  });

  it('assumes 45 minutes and flags the estimate when runtime is unknown', () => {
    expect(planRuntime(13, null)).toEqual({
      totalRuntimeMinutes: 585,
      runtimeEstimated: true,
    });
  });
});

describe('planSchedule', () => {
  it('counts today as day 1', () => {
    const today = new Date('2026-12-30T15:00:00.000Z');

    expect(planSchedule(12, 6, today)).toEqual({
      finishInDays: 2,
      finishDate: '2026-12-31',
    });
    expect(planSchedule(6, 6, today)).toEqual({
      finishInDays: 1,
      finishDate: '2026-12-30',
    });
    expect(planSchedule(13, 6, today)).toEqual({
      finishInDays: 3,
      finishDate: '2027-01-01',
    });
  });

  it('uses UTC dates across month and year boundaries', () => {
    const today = new Date('2026-12-31T23:30:00.000Z');

    expect(planSchedule(90, 3, today)).toEqual({
      finishInDays: 30,
      finishDate: '2027-01-29',
    });
  });
});
