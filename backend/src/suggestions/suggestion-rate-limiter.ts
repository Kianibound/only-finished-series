import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_IP = 5;

@Injectable()
export class SuggestionRateLimiter {
  private readonly windows = new Map<string, number[]>();

  assertAllowed(ip: string | undefined, now = Date.now()): void {
    if (!ip) {
      return;
    }

    const key = `ip:${ip}`;
    const recent = (this.windows.get(key) ?? []).filter(
      (timestamp) => now - timestamp < WINDOW_MS,
    );

    if (recent.length >= MAX_PER_IP) {
      this.windows.set(key, recent);
      throw new HttpException(
        'Too many suggestions. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    recent.push(now);
    this.windows.set(key, recent);
  }
}
