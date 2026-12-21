import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { ListSeriesQueryDto } from './dto/list-series-query.dto';

async function parseQuery(input: Record<string, unknown>) {
  const dto = plainToInstance(ListSeriesQueryDto, input);
  const errors = await validate(dto);
  return { dto, errors };
}

describe('ListSeriesQueryDto', () => {
  it('clamps limit above 50', async () => {
    const { dto, errors } = await parseQuery({ limit: '100' });

    expect(errors).toHaveLength(0);
    expect(dto.limit).toBe(50);
  });

  it('rejects an out-of-range rating, negative votes, and an unknown sort', async () => {
    const rating = await parseQuery({ minRating: '99' });
    const votes = await parseQuery({ minVotes: '-1' });
    const sort = await parseQuery({ sort: 'unknown' });

    expect(rating.errors.length).toBeGreaterThan(0);
    expect(votes.errors.length).toBeGreaterThan(0);
    expect(sort.errors.length).toBeGreaterThan(0);
  });

  it('accepts minVotes and maxVotes', async () => {
    const { dto, errors } = await parseQuery({
      minVotes: '500',
      maxVotes: '499',
    });

    expect(errors).toHaveLength(0);
    expect(dto.minVotes).toBe(500);
    expect(dto.maxVotes).toBe(499);
  });

  it('accepts the ascending rating sort', async () => {
    const { dto, errors } = await parseQuery({ sort: 'rating-asc' });

    expect(errors).toHaveLength(0);
    expect(dto.sort).toBe('rating-asc');
  });

  it('accepts the virtual anime genre slug', async () => {
    const { dto, errors } = await parseQuery({ genre: 'anime' });

    expect(errors).toHaveLength(0);
    expect(dto.genre).toEqual(['anime']);
  });

  it('accepts each region value', async () => {
    for (const region of [
      'british',
      'european',
      'korean',
      'japanese',
      'turkish',
    ]) {
      const { dto, errors } = await parseQuery({ region });

      expect(errors).toHaveLength(0);
      expect(dto.region).toBe(region);
    }
  });

  it('rejects an unknown region', async () => {
    const { errors } = await parseQuery({ region: 'martian' });

    expect(errors.length).toBeGreaterThan(0);
  });

  it('accepts repeatable slugs', async () => {
    const { dto, errors } = await parseQuery({
      genre: ['drama', 'crime'],
      network: 'amc',
    });

    expect(errors).toHaveLength(0);
    expect(dto.genre).toEqual(['drama', 'crime']);
    expect(dto.network).toEqual(['amc']);
  });
  it('rejects an oversized search query and page number', async () => {
    const longQuery = await parseQuery({ q: 'x'.repeat(201) });
    const hugePage = await parseQuery({ page: '10001' });
    const ok = await parseQuery({ q: 'dark', page: '3' });

    expect(longQuery.errors.length).toBeGreaterThan(0);
    expect(hugePage.errors.length).toBeGreaterThan(0);
    expect(ok.errors).toHaveLength(0);
  });
});
