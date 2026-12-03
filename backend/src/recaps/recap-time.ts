const TEHRAN_OFFSET_MS = 3.5 * 60 * 60 * 1000;

export type RecapPeriodType = 'MONTHLY' | 'YEARLY';

export interface RecapPeriodRange {
  start: Date;
  end: Date;
}

export interface RecapPeriodDescriptor {
  periodType: RecapPeriodType;
  periodKey: string;
  label: string;
}

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;
const YEAR_PATTERN = /^(\d{4})$/;

export function parsePeriodKey(
  key: string,
): { periodType: RecapPeriodType; year: number; month: number | null } | null {
  const monthMatch = MONTH_PATTERN.exec(key);

  if (monthMatch) {
    return {
      periodType: 'MONTHLY',
      year: Number(monthMatch[1]),
      month: Number(monthMatch[2]),
    };
  }

  const yearMatch = YEAR_PATTERN.exec(key);

  if (yearMatch) {
    return {
      periodType: 'YEARLY',
      year: Number(yearMatch[1]),
      month: null,
    };
  }

  return null;
}

function tehranMidnightUtc(
  year: number,
  monthIndex: number,
  day: number,
): Date {
  return new Date(Date.UTC(year, monthIndex, day) - TEHRAN_OFFSET_MS);
}

export function periodRange(
  periodType: RecapPeriodType,
  key: string,
): RecapPeriodRange {
  const parsed = parsePeriodKey(key);

  if (!parsed || parsed.periodType !== periodType) {
    throw new Error(`Invalid ${periodType} period key: ${key}`);
  }

  if (periodType === 'MONTHLY' && parsed.month !== null) {
    return {
      start: tehranMidnightUtc(parsed.year, parsed.month - 1, 1),
      end: tehranMidnightUtc(parsed.year, parsed.month, 1),
    };
  }

  return {
    start: tehranMidnightUtc(parsed.year, 0, 1),
    end: tehranMidnightUtc(parsed.year + 1, 0, 1),
  };
}

export function isPeriodComplete(
  periodType: RecapPeriodType,
  key: string,
  now: Date = new Date(),
): boolean {
  return periodRange(periodType, key).end.getTime() <= now.getTime();
}

function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function monthLabel(year: number, month: number): string {
  const date = new Date(Date.UTC(year, month - 1, 1));

  return date.toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function latestCompletedPeriods(
  now: Date = new Date(),
): RecapPeriodDescriptor[] {
  const tehranNow = new Date(now.getTime() + TEHRAN_OFFSET_MS);
  const year = tehranNow.getUTCFullYear();
  const month = tehranNow.getUTCMonth() + 1;
  const periods: RecapPeriodDescriptor[] = [];

  for (let offset = 1; offset <= 2; offset += 1) {
    const monthIndex = month - offset;
    const periodYear = monthIndex <= 0 ? year - 1 : year;
    const periodMonth = monthIndex <= 0 ? monthIndex + 12 : monthIndex;

    periods.push({
      periodType: 'MONTHLY',
      periodKey: monthKey(periodYear, periodMonth),
      label: monthLabel(periodYear, periodMonth),
    });
  }

  periods.push({
    periodType: 'YEARLY',
    periodKey: String(year - 1),
    label: `Year ${year - 1}`,
  });

  return periods;
}

export function periodLabel(periodType: RecapPeriodType, key: string): string {
  const parsed = parsePeriodKey(key);

  if (!parsed) {
    return key;
  }

  if (parsed.periodType === 'MONTHLY' && parsed.month !== null) {
    return monthLabel(parsed.year, parsed.month);
  }

  return `Year ${parsed.year}`;
}
