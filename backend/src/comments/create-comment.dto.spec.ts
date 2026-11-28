import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreateCommentDto } from './dto/create-comment.dto';

async function parseBody(body: unknown) {
  const dto = plainToInstance(CreateCommentDto, { body });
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
});
