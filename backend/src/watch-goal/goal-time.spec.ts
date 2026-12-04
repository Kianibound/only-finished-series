import { describe, expect, it } from 'vitest';
import { tehranYear, yearRange } from './goal-time';

describe('goal-time', () => {
  it('uses the Tehran calendar year', () => {
    expect(tehranYear(new Date('2026-06-15T10:00:00Z'))).toBe(2026);
  });

  it('keeps 23:59 Tehran on Dec 31 in the old year', () => {
    expect(tehranYear(new Date('2026-12-31T20:29:59Z'))).toBe(2026);
  });

  it('rolls into the new year at 00:00 Tehran', () => {
    expect(tehranYear(new Date('2026-12-31T20:30:00Z'))).toBe(2027);
  });

  it('uses Tehran midnight for the year range', () => {
    const { start, end } = yearRange(2026);

    expect(start.toISOString()).toBe('2025-12-31T20:30:00.000Z');
    expect(end.toISOString()).toBe('2026-12-31T20:30:00.000Z');
  });
});
