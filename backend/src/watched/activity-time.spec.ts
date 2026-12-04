import { describe, expect, it } from 'vitest';
import { activityWindow, tehranDayKey } from './activity-time';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('activity-time', () => {
  it('uses the Tehran day, not the UTC day, around midnight', () => {
    expect(tehranDayKey(new Date('2026-12-03T20:29:00.000Z'))).toBe(
      '2026-12-03',
    );
    expect(tehranDayKey(new Date('2026-12-03T20:30:00.000Z'))).toBe(
      '2026-12-04',
    );
  });

  it('builds a Sunday-aligned window of whole weeks ending today in Tehran', () => {
    const window = activityWindow(new Date('2026-12-04T15:00:00.000Z'));
    const start = Date.parse(`${window.startDate}T00:00:00.000Z`);
    const end = Date.parse(`${window.endDate}T00:00:00.000Z`);

    expect(new Date(start).getUTCDay()).toBe(0);
    expect(end - start).toBe(369 * DAY_MS);
    expect(Math.ceil((end - start + DAY_MS) / (7 * DAY_MS))).toBe(53);
    expect(window.endDate).toBe('2026-12-04');
    expect(window.startDate).toBe('2025-11-30');
  });
});
