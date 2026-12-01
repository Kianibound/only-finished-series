import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { UpdateCommentDto } from './dto/update-comment.dto';

async function parseBody(body: unknown, extra: Record<string, unknown> = {}) {
  const dto = plainToInstance(UpdateCommentDto, { body, ...extra });
  const errors = await validate(dto);
  return { dto, errors };
}

describe('UpdateCommentDto', () => {
  it('trims and accepts a normal body with no spoiler flag', async () => {
    const { dto, errors } = await parseBody('  Edited text  ');

    expect(errors).toHaveLength(0);
    expect(dto.body).toBe('Edited text');
    expect(dto.isSpoiler).toBeUndefined();
  });

  it('accepts a spoiler flag', async () => {
    const { dto, errors } = await parseBody('Spoiler edit', {
      isSpoiler: true,
    });

    expect(errors).toHaveLength(0);
    expect(dto.isSpoiler).toBe(true);
  });

  it('rejects empty and whitespace-only bodies', async () => {
    const empty = await parseBody('');
    const whitespace = await parseBody('   ');

    expect(empty.errors.length).toBeGreaterThan(0);
    expect(whitespace.errors.length).toBeGreaterThan(0);
  });

  it('rejects a non-boolean spoiler flag', async () => {
    const { errors } = await parseBody('Edited text', { isSpoiler: 'yes' });

    expect(errors.length).toBeGreaterThan(0);
  });

  it('accepts 5000 characters and rejects 5001', async () => {
    const atLimit = await parseBody('a'.repeat(5000));
    const overLimit = await parseBody('a'.repeat(5001));

    expect(atLimit.errors).toHaveLength(0);
    expect(overLimit.errors.length).toBeGreaterThan(0);
  });
});
