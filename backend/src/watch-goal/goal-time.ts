const TEHRAN_OFFSET_MS = 3.5 * 60 * 60 * 1000;

/** The challenge year rolls over at 00:00 Tehran, like the site's other dates. */
export function tehranYear(now: Date = new Date()): number {
  return new Date(now.getTime() + TEHRAN_OFFSET_MS).getUTCFullYear();
}

export function yearRange(year: number): { start: Date; end: Date } {
  return {
    start: new Date(Date.UTC(year, 0, 1) - TEHRAN_OFFSET_MS),
    end: new Date(Date.UTC(year + 1, 0, 1) - TEHRAN_OFFSET_MS),
  };
}
