/**
 * Time planner — "I have a weekend / a week / a month, what finished
 * series fits?" Pure budget, ranking, runtime and date math; the
 * candidate query lives in SeriesService.plan.
 *
 * Budgets (episodes a viewer can realistically finish):
 * - weekend: 2 days x 6 episodes/day = 12
 * - week:    7 days x 4 episodes/day = 28
 * - month:  30 days x 3 episodes/day = 90
 * Candidates may overshoot the budget by up to 15% (a 13-episode
 * series still fits a 12-episode weekend with one longer evening);
 * the service query caps episodeCount at floor(budget * 1.15).
 *
 * Ranking: candidates arrive ordered by worthScore (top 80), then
 *   fit = episodeCount / budget
 *   rankScore = worthScore - 1.2 * max(0, 0.55 - fit)
 * A series much shorter than the window is penalized (a 4-episode
 * miniseries is a weak answer to "fill my month"), but only mildly:
 * at fit 0 the penalty caps at 0.66 points, so a clearly better
 * short series can still win. Overshooting the budget is not
 * penalized here — the 15% query cap already bounds it, and finishing
 * a day late beats padding with a worse pick. Ties break by
 * worthScore, then title, so results are deterministic.
 *
 * The planner never pads: fewer than 3 honest fits means fewer than
 * 3 items, and none means an empty list.
 */
export const PLAN_WINDOWS = ['weekend', 'week', 'month'] as const;

export type PlanWindow = (typeof PLAN_WINDOWS)[number];

export interface PlanBudget {
  days: number;
  episodesPerDay: number;
  episodeBudget: number;
}

export const PLAN_BUDGETS: Record<PlanWindow, PlanBudget> = {
  weekend: { days: 2, episodesPerDay: 6, episodeBudget: 12 },
  week: { days: 7, episodesPerDay: 4, episodeBudget: 28 },
  month: { days: 30, episodesPerDay: 3, episodeBudget: 90 },
};

/** Candidates may exceed the episode budget by this factor. */
export const PLAN_OVERSHOOT_FACTOR = 1.15;

/** Below this fit (episodeCount / budget) the shortness penalty bites. */
export const PLAN_SHORT_FIT_THRESHOLD = 0.55;
export const PLAN_SHORT_FIT_PENALTY = 1.2;

export const PLAN_RESULT_LIMIT = 3;
export const PLAN_CANDIDATE_LIMIT = 80;

/** Assumed episode length when TMDB has no runtime; flagged estimated. */
export const DEFAULT_EPISODE_RUNTIME_MINUTES = 45;

export function maxEpisodeCount(episodeBudget: number): number {
  return Math.floor(episodeBudget * PLAN_OVERSHOOT_FACTOR);
}

export function planRankScore(
  worthScore: number,
  episodeCount: number,
  episodeBudget: number,
): number {
  const fit = episodeCount / episodeBudget;
  return (
    worthScore -
    PLAN_SHORT_FIT_PENALTY * Math.max(0, PLAN_SHORT_FIT_THRESHOLD - fit)
  );
}

export interface PlanCandidate {
  title: string;
  episodeCount: number;
  worthScore: number;
}

export function rankPlanCandidates<T extends PlanCandidate>(
  candidates: T[],
  episodeBudget: number,
  limit: number = PLAN_RESULT_LIMIT,
): T[] {
  return [...candidates]
    .sort(
      (a, b) =>
        planRankScore(b.worthScore, b.episodeCount, episodeBudget) -
          planRankScore(a.worthScore, a.episodeCount, episodeBudget) ||
        b.worthScore - a.worthScore ||
        a.title.localeCompare(b.title),
    )
    .slice(0, limit);
}

export interface PlanRuntime {
  totalRuntimeMinutes: number;
  runtimeEstimated: boolean;
}

export function planRuntime(
  episodeCount: number,
  episodeRuntime: number | null,
): PlanRuntime {
  return {
    totalRuntimeMinutes:
      episodeCount * (episodeRuntime ?? DEFAULT_EPISODE_RUNTIME_MINUTES),
    runtimeEstimated: episodeRuntime === null,
  };
}

export interface PlanSchedule {
  finishInDays: number;
  /** UTC calendar date, YYYY-MM-DD. */
  finishDate: string;
}

/**
 * Watching episodesPerDay starting today: finishInDays counts today
 * as day 1, so finishDate = today + finishInDays - 1 (UTC date math,
 * no timezone drift).
 */
export function planSchedule(
  episodeCount: number,
  episodesPerDay: number,
  today: Date,
): PlanSchedule {
  const finishInDays = Math.ceil(episodeCount / episodesPerDay);
  const finish = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
  );
  finish.setUTCDate(finish.getUTCDate() + finishInDays - 1);

  return {
    finishInDays,
    finishDate: finish.toISOString().slice(0, 10),
  };
}
