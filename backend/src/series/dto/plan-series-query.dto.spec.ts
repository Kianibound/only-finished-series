import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { PlanSeriesQueryDto } from './plan-series-query.dto';

async function parseQuery(value: unknown) {
  const dto = plainToInstance(PlanSeriesQueryDto, value);
  const errors = await validate(dto);
  return { dto, errors };
}

describe('PlanSeriesQueryDto', () => {
  it('accepts each window', async () => {
    for (const window of ['weekend', 'week', 'month']) {
      const { dto, errors } = await parseQuery({ window });
      expect(errors).toHaveLength(0);
      expect(dto.window).toBe(window);
    }
  });

  it('requires a valid window', async () => {
    for (const value of [{}, { window: 'year' }, { window: 'WEEK' }]) {
      const { errors } = await parseQuery(value);
      expect(errors.length).toBeGreaterThan(0);
    }
  });

  it('accepts a genre slug and rejects non-slugs', async () => {
    const ok = await parseQuery({ window: 'week', genre: 'sci-fi' });
    expect(ok.errors).toHaveLength(0);

    for (const genre of ['Sci Fi', 'drama!', '']) {
      const { errors } = await parseQuery({ window: 'week', genre });
      expect(errors.length).toBeGreaterThan(0);
    }
  });

  it('parses the exclude list into tmdbIds', async () => {
    const { dto, errors } = await parseQuery({
      window: 'weekend',
      exclude: '1396, 66732,95396',
    });

    expect(errors).toHaveLength(0);
    expect(dto.exclude).toEqual([1396, 66732, 95396]);
  });

  it('rejects malformed exclude values instead of dropping them', async () => {
    for (const exclude of ['abc', '1396,xyz', '1.5', '-3', '0']) {
      const { errors } = await parseQuery({ window: 'week', exclude });
      expect(errors.length).toBeGreaterThan(0);
    }
  });

  it('caps the exclude list at 50 ids', async () => {
    const fifty = Array.from({ length: 50 }, (_, index) => index + 1).join(',');
    const fiftyOne = Array.from({ length: 51 }, (_, index) => index + 1).join(
      ',',
    );

    expect(
      (await parseQuery({ window: 'week', exclude: fifty })).errors,
    ).toHaveLength(0);
    expect(
      (await parseQuery({ window: 'week', exclude: fiftyOne })).errors.length,
    ).toBeGreaterThan(0);
  });
});
