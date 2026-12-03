import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { UpsertVerdictDto } from './upsert-verdict.dto';

async function parseScore(value: unknown) {
  const dto = plainToInstance(UpsertVerdictDto, { score: value });
  const errors = await validate(dto);
  return { dto, errors };
}

describe('UpsertVerdictDto', () => {
  it('accepts integer scores from 1 to 10', async () => {
    for (const value of [1, 5, 10]) {
      const { errors } = await parseScore(value);
      expect(errors).toHaveLength(0);
    }
  });

  it('rejects out-of-range and non-integer scores', async () => {
    for (const value of [0, 11, -1, 5.5, '5', null, undefined]) {
      const { errors } = await parseScore(value);
      expect(errors.length).toBeGreaterThan(0);
    }
  });
});
