import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreateCommentDto } from './dto/create-comment.dto';

async function parseBody(body: unknown, extra: Record<string, unknown> = {}) {
  const dto = plainToInstance(CreateCommentDto, { body, ...extra });
  const errors = await validate(dto);
  return { dto, errors };
}

describe('CreateCommentDto', () => {
  it('rejects empty and whitespace-only bodies', async () => {
    const empty = await parseBody('');
    const whitespace = await parseBody('   ');

    expect(empty.errors.length).toBeGreaterThan(0);
    expect(whitespace.errors.length).toBeGreaterThan(0);
  });

  it('trims and accepts a normal body', async () => {
    const { dto, errors } = await parseBody('  Hello  ');

    expect(errors).toHaveLength(0);
    expect(dto.body).toBe('Hello');
  });

  it('accepts a boolean isSpoiler flag', async () => {
    const spoiler = await parseBody('Spoilers ahead', { isSpoiler: true });
    const normal = await parseBody('No spoilers', { isSpoiler: false });

    expect(spoiler.errors).toHaveLength(0);
    expect(spoiler.dto.isSpoiler).toBe(true);
    expect(normal.errors).toHaveLength(0);
    expect(normal.dto.isSpoiler).toBe(false);
  });

  it('defaults isSpoiler to false when absent', async () => {
    const { dto, errors } = await parseBody('Hello');

    expect(errors).toHaveLength(0);
    expect(dto.isSpoiler).toBe(false);
  });

  it('rejects a non-boolean isSpoiler value', async () => {
    const { errors } = await parseBody('Hello', { isSpoiler: 'true' });

    expect(errors.length).toBeGreaterThan(0);
  });

  it('accepts 5000 characters and rejects 5001', async () => {
    const atLimit = await parseBody('a'.repeat(5000));
    const overLimit = await parseBody('a'.repeat(5001));

    expect(atLimit.errors).toHaveLength(0);
    expect(overLimit.errors.length).toBeGreaterThan(0);
  });
});
