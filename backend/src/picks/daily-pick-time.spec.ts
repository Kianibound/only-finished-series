import { describe, expect, it } from 'vitest';
import { tehranDayKey } from './daily-pick-time';

describe('tehranDayKey', () => {
  it('uses the Tehran calendar date', () => {
    expect(tehranDayKey(new Date('2026-12-03T10:00:00Z'))).toBe('2026-12-03');
  });

  it('stays on the same day at 23:59 Tehran', () => {
    expect(tehranDayKey(new Date('2026-12-03T20:29:59Z'))).toBe('2026-12-03');
  });

  it('rolls over at 00:00 Tehran', () => {
    expect(tehranDayKey(new Date('2026-12-03T20:30:00Z'))).toBe('2026-12-04');
  });

  it('handles the Tehran new year boundary', () => {
    expect(tehranDayKey(new Date('2026-12-31T20:30:00Z'))).toBe('2027-01-01');
  });
});
