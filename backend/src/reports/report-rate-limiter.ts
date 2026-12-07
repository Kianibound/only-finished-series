import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

const WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_PER_USER_PER_DAY = 5;

/**
 * Mirrors SuggestionRateLimiter, but per authenticated user per day instead
 * of per IP per hour: a user may file at most 5 "not finished" reports a
 * day. In-memory like the suggestion limiter — it resets on restart and
 * only counts on this instance.
 */
@Injectable()
export class ReportRateLimiter {
  private readonly windows = new Map<string, number[]>();

  assertAllowed(userId: number, now = Date.now()): void {
    const key = `user:${userId}`;
    const recent = (this.windows.get(key) ?? []).filter(
      (timestamp) => now - timestamp < WINDOW_MS,
    );

    if (recent.length >= MAX_PER_USER_PER_DAY) {
      this.windows.set(key, recent);
      throw new HttpException(
        'Too many reports. Please try again tomorrow.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    recent.push(now);
    this.windows.set(key, recent);
  }
}
