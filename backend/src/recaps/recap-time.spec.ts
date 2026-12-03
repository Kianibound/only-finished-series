import { describe, expect, it } from 'vitest';
import {
  isPeriodComplete,
  latestCompletedPeriods,
  parsePeriodKey,
  periodLabel,
  periodRange,
} from './recap-time';

describe('recap-time', () => {
  it('parses month and year keys', () => {
    expect(parsePeriodKey('2026-11')).toEqual({
      periodType: 'MONTHLY',
      year: 2026,
      month: 11,
    });
    expect(parsePeriodKey('2025')).toEqual({
      periodType: 'YEARLY',
      year: 2025,
      month: null,
    });
    expect(parsePeriodKey('2026-13')).toBeNull();
    expect(parsePeriodKey('2026-1')).toBeNull();
  });

  it('uses Tehran midnight for monthly bounds', () => {
    const { start, end } = periodRange('MONTHLY', '2026-11');

    expect(start.toISOString()).toBe('2026-10-31T20:30:00.000Z');
    expect(end.toISOString()).toBe('2026-11-30T20:30:00.000Z');
  });

  it('keeps 23:59 Tehran in the month and rolls at 00:00', () => {
    const { start, end } = periodRange('MONTHLY', '2026-11');
    const lastMinute = new Date('2026-11-30T20:29:59Z');
    const nextMonth = new Date('2026-11-30T20:30:00Z');

    expect(lastMinute.getTime()).toBeGreaterThanOrEqual(start.getTime());
    expect(lastMinute.getTime()).toBeLessThan(end.getTime());
    expect(nextMonth.getTime()).toBeGreaterThanOrEqual(end.getTime());
  });

  it('uses Tehran midnight for yearly bounds', () => {
    const { start, end } = periodRange('YEARLY', '2026');

    expect(start.toISOString()).toBe('2025-12-31T20:30:00.000Z');
    expect(end.toISOString()).toBe('2026-12-31T20:30:00.000Z');
  });

  it('rolls the year at Tehran midnight', () => {
    const { end } = periodRange('YEARLY', '2026');
    const lastMinute = new Date('2026-12-31T20:29:59Z');
    const nextYear = new Date('2026-12-31T20:30:00Z');

    expect(lastMinute.getTime()).toBeLessThan(end.getTime());
    expect(nextYear.getTime()).toEqual(end.getTime());
  });

  it('only completes a period after its Tehran end', () => {
    expect(
      isPeriodComplete('MONTHLY', '2026-11', new Date('2026-11-30T20:29:59Z')),
    ).toBe(false);
    expect(
      isPeriodComplete('MONTHLY', '2026-11', new Date('2026-11-30T20:30:00Z')),
    ).toBe(true);
  });

  it('lists the two previous months and the previous year', () => {
    const periods = latestCompletedPeriods(new Date('2026-12-03T10:00:00Z'));

    expect(periods).toEqual([
      {
        periodType: 'MONTHLY',
        periodKey: '2026-11',
        label: 'November 2026',
      },
      {
        periodType: 'MONTHLY',
        periodKey: '2026-10',
        label: 'October 2026',
      },
      {
        periodType: 'YEARLY',
        periodKey: '2025',
        label: 'Year 2025',
      },
    ]);
  });

  it('wraps the previous months into the prior year', () => {
    const periods = latestCompletedPeriods(new Date('2026-01-15T10:00:00Z'));

    expect(periods.map((period) => period.periodKey)).toEqual([
      '2025-12',
      '2025-11',
      '2025',
    ]);
  });

  it('labels periods', () => {
    expect(periodLabel('MONTHLY', '2026-11')).toBe('November 2026');
    expect(periodLabel('YEARLY', '2025')).toBe('Year 2025');
  });
});
