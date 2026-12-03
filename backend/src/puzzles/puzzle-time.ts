const TEHRAN_OFFSET_MS = 3.5 * 60 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const WEEK_ANCHOR_MS = Date.parse('2026-01-02T00:00:00+03:30');

export function currentWeekStart(now: Date = new Date()): Date {
  const tehranNow = new Date(now.getTime() + TEHRAN_OFFSET_MS);
  const day = tehranNow.getUTCDay();
  const daysSinceFriday = (day + 7 - 5) % 7;
  const fridayLocalMs = Date.UTC(
    tehranNow.getUTCFullYear(),
    tehranNow.getUTCMonth(),
    tehranNow.getUTCDate() - daysSinceFriday,
  );

  return new Date(fridayLocalMs - TEHRAN_OFFSET_MS);
}

export function puzzleWeek(now: Date = new Date()): {
  publishAt: Date;
  closesAt: Date;
  number: number;
} {
  const publishAt = currentWeekStart(now);
  const closesAt = new Date(publishAt.getTime() + WEEK_MS);
  const number =
    Math.floor((publishAt.getTime() - WEEK_ANCHOR_MS) / WEEK_MS) + 1;

  return { publishAt, closesAt, number };
}

export function isPuzzleOpen(
  puzzle: { publishAt: Date; closesAt: Date },
  now: Date = new Date(),
): boolean {
  return (
    now.getTime() >= puzzle.publishAt.getTime() &&
    now.getTime() < puzzle.closesAt.getTime()
  );
}

export function weekIndex(publishAt: Date): number {
  return Math.floor((publishAt.getTime() - WEEK_ANCHOR_MS) / WEEK_MS) + 1;
}
