import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { UpsertEndingVoteDto } from './upsert-ending-vote.dto';

async function parseVote(value: unknown) {
  const dto = plainToInstance(UpsertEndingVoteDto, value);
  const errors = await validate(dto);
  return { dto, errors };
}

describe('UpsertEndingVoteDto', () => {
  it('accepts the three enum answers', async () => {
    const { dto, errors } = await parseVote({
      ending: 'OPEN',
      satisfaction: 'MIXED',
      worthIt: 'MAYBE',
    });

    expect(errors).toHaveLength(0);
    expect(dto.ending).toBe('OPEN');
    expect(dto.satisfaction).toBe('MIXED');
    expect(dto.worthIt).toBe('MAYBE');
  });

  it('rejects values outside the enums', async () => {
    for (const value of [
      { ending: 'closed', satisfaction: 'SATISFIED', worthIt: 'YES' },
      { ending: 'CLOSED', satisfaction: 'HAPPY', worthIt: 'YES' },
      { ending: 'CLOSED', satisfaction: 'SATISFIED', worthIt: 'yes' },
      { ending: 'CLOSED', satisfaction: 'SATISFIED' },
      { ending: null, satisfaction: 'SATISFIED', worthIt: 'YES' },
      {},
    ]) {
      const { errors } = await parseVote(value);
      expect(errors.length).toBeGreaterThan(0);
    }
  });
});
