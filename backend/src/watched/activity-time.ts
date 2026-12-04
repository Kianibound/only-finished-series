const TEHRAN_OFFSET_MS = 3.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 52 * 7;

export interface ActivityWindow {
  /** First day of the grid (a Sunday), as a Tehran `YYYY-MM-DD` key. */
  startDate: string;
  /** Last day of the grid (today in Tehran), as a Tehran `YYYY-MM-DD` key. */
  endDate: string;
  /** Tehran midnight of `startDate`, as an absolute instant. */
  start: Date;
  /** Tehran midnight after `endDate`, as an absolute instant (exclusive). */
  end: Date;
}

export function tehranDayKey(date: Date): string {
  return new Date(date.getTime() + TEHRAN_OFFSET_MS).toISOString().slice(0, 10);
}

function dayKeyToUtc(key: string): number {
  return Date.parse(`${key}T00:00:00.000Z`);
}

/**
 * Fixed last-12-months window aligned to whole weeks, so the grid always has
 * seven rows and ~53 columns. Weeks start on Sunday.
 */
export function activityWindow(now: Date = new Date()): ActivityWindow {
  const endDate = tehranDayKey(now);
  const endUtc = dayKeyToUtc(endDate);
  const firstDayUtc = endUtc - WINDOW_DAYS * DAY_MS;
  const gridStartUtc = firstDayUtc - new Date(firstDayUtc).getUTCDay() * DAY_MS;
  const startDate = new Date(gridStartUtc).toISOString().slice(0, 10);

  return {
    startDate,
    endDate,
    start: new Date(gridStartUtc - TEHRAN_OFFSET_MS),
    end: new Date(endUtc - TEHRAN_OFFSET_MS + DAY_MS),
  };
}
