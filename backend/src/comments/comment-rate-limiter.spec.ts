import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { CommentRateLimiter } from './comment-rate-limiter';

describe('CommentRateLimiter', () => {
  it('allows five comments per minute per user', () => {
    const limiter = new CommentRateLimiter();

    for (let index = 0; index < 5; index += 1) {
      expect(() => limiter.assertAllowed(1, 1_000)).not.toThrow();
    }

    try {
      limiter.assertAllowed(1, 1_000);
      throw new Error('Expected rate limit');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
    }
  });

  it('tracks users separately and clears after the window', () => {
    const limiter = new CommentRateLimiter();

    for (let index = 0; index < 5; index += 1) {
      limiter.assertAllowed(1, 1_000);
    }

    expect(() => limiter.assertAllowed(2, 1_000)).not.toThrow();
    expect(() => limiter.assertAllowed(1, 62_000)).not.toThrow();
  });
});
