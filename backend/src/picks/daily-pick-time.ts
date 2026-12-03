const TEHRAN_OFFSET_MS = 3.5 * 60 * 60 * 1000;

/**
 * The daily draw rolls over at 00:00 Tehran time, matching the puzzle's
 * Tehran-based week convention. Iran does not observe DST.
 */
export function tehranDayKey(now: Date = new Date()): string {
  const tehranNow = new Date(now.getTime() + TEHRAN_OFFSET_MS);

  return [
    tehranNow.getUTCFullYear(),
    String(tehranNow.getUTCMonth() + 1).padStart(2, '0'),
    String(tehranNow.getUTCDate()).padStart(2, '0'),
  ].join('-');
}
