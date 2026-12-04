import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { SuggestQueryDto } from './suggest-query.dto';

async function parseQuery(value: Record<string, string>) {
  const dto = plainToInstance(SuggestQueryDto, value);
  const errors = await validate(dto);
  return { dto, errors };
}

describe('SuggestQueryDto', () => {
  it('accepts a query and an optional guest token', async () => {
    const { dto, errors } = await parseQuery({
      q: 'breaking',
      guestToken: 'guest-token-1',
    });

    expect(errors).toHaveLength(0);
    expect(dto.guestToken).toBe('guest-token-1');
  });

  it('accepts a query without a guest token', async () => {
    const { errors } = await parseQuery({ q: 'breaking' });
    expect(errors).toHaveLength(0);
  });

  it('rejects a query shorter than two characters', async () => {
    const { errors } = await parseQuery({ q: 'b' });
    expect(errors.length).toBeGreaterThan(0);
  });
});
