import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { VoteCommentDto } from './dto/vote-comment.dto';

async function parseVote(value: unknown) {
  const dto = plainToInstance(VoteCommentDto, { value });
  const errors = await validate(dto);
  return { dto, errors };
}

describe('VoteCommentDto', () => {
  it('accepts LIKE and DISLIKE', async () => {
    const like = await parseVote('LIKE');
    const dislike = await parseVote('DISLIKE');

    expect(like.errors).toHaveLength(0);
    expect(like.dto.value).toBe('LIKE');
    expect(dislike.errors).toHaveLength(0);
    expect(dislike.dto.value).toBe('DISLIKE');
  });

  it('rejects any other value', async () => {
    for (const value of ['UP', 'like', '', null, 1]) {
      const { errors } = await parseVote(value);
      expect(errors.length).toBeGreaterThan(0);
    }
  });
});
