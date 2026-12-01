import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_USER = 5;
const MAX_PER_IP = 10;

@Injectable()
export class CommentRateLimiter {
  private readonly windows = new Map<string, number[]>();

  assertAllowed(
    userId: number,
    ip: string | undefined,
    now = Date.now(),
  ): void {
    this.check(`user:${userId}`, MAX_PER_USER, now);

    if (ip) {
      this.check(`ip:${ip}`, MAX_PER_IP, now);
    }
  }

  private check(key: string, max: number, now: number): void {
    const recent = (this.windows.get(key) ?? []).filter(
      (timestamp) => now - timestamp < WINDOW_MS,
    );

    if (recent.length >= max) {
      this.windows.set(key, recent);
      throw new HttpException(
        'Too many comments. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    recent.push(now);
    this.windows.set(key, recent);
  }
}
