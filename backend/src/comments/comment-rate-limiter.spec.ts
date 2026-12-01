import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { CommentRateLimiter } from './comment-rate-limiter';

const MINUTE = 60_000;
const TEN_MINUTES = 10 * MINUTE;

describe('CommentRateLimiter', () => {
  it('allows five comments per 10 minutes per user', () => {
    const limiter = new CommentRateLimiter();

    for (let index = 0; index < 5; index += 1) {
      expect(() => limiter.assertAllowed(1, undefined, 1_000)).not.toThrow();
    }

    try {
      limiter.assertAllowed(1, undefined, 1_000);
      throw new Error('Expected rate limit');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
    }
  });

  it('tracks users separately and clears after the window', () => {
    const limiter = new CommentRateLimiter();

    for (let index = 0; index < 5; index += 1) {
      limiter.assertAllowed(1, undefined, 1_000);
    }

    expect(() => limiter.assertAllowed(2, undefined, 1_000)).not.toThrow();
    expect(() =>
      limiter.assertAllowed(1, undefined, 1_000 + TEN_MINUTES + 1),
    ).not.toThrow();
  });

  it('limits per IP across different users', () => {
    const limiter = new CommentRateLimiter();

    for (let index = 0; index < 10; index += 1) {
      limiter.assertAllowed(index + 1, '203.0.113.5', 1_000);
    }

    expect(() => limiter.assertAllowed(999, '203.0.113.5', 1_000)).toThrow(
      HttpException,
    );
    expect(() =>
      limiter.assertAllowed(999, '203.0.113.6', 1_000),
    ).not.toThrow();
  });
});
