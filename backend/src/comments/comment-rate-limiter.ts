import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

const MAX_COMMENTS_PER_WINDOW = 5;
const WINDOW_MS = 60_000;

@Injectable()
export class CommentRateLimiter {
  private readonly windows = new Map<number, number[]>();

  assertAllowed(userId: number, now = Date.now()): void {
    const recent = (this.windows.get(userId) ?? []).filter(
      (timestamp) => now - timestamp < WINDOW_MS,
    );

    if (recent.length >= MAX_COMMENTS_PER_WINDOW) {
      this.windows.set(userId, recent);
      throw new HttpException(
        'Too many comments. Please try again shortly.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    recent.push(now);
    this.windows.set(userId, recent);
  }
}
