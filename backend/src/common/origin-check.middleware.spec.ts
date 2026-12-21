import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { createOriginCheckMiddleware } from './origin-check.middleware';

const ALLOWED = ['http://localhost:3001'];

function run(headers: Record<string, string>, method = 'POST') {
  const middleware = createOriginCheckMiddleware(ALLOWED);
  const request = { method, headers } as unknown as Request;
  const status = vi.fn().mockReturnThis();
  const json = vi.fn().mockReturnThis();
  const response = { status, json } as unknown as Response;
  const next = vi.fn();

  middleware(request, response, next);

  return { next, status };
}

describe('Origin check middleware (CSRF)', () => {
  it('allows a mutation from an allowlisted origin', () => {
    const { next, status } = run({
      origin: 'http://localhost:3001',
      cookie: 'fs_access_token=abc',
    });

    expect(next).toHaveBeenCalledTimes(1);
    expect(status).not.toHaveBeenCalled();
  });

  it('rejects a mutation from a foreign origin with 403', () => {
    const { next, status } = run({
      origin: 'https://evil.example',
      cookie: 'fs_access_token=abc',
    });

    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(403);
  });

  it('rejects a foreign origin even without auth cookies', () => {
    const { next, status } = run({ origin: 'https://evil.example' });

    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(403);
  });

  it('rejects a cookie-bearing mutation with no Origin or Referer', () => {
    const { next, status } = run({ cookie: 'fs_refresh_token=abc' });

    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(403);
  });

  it('allows a mutation with no cookies and no Origin (non-browser)', () => {
    const { next, status } = run({});

    expect(next).toHaveBeenCalledTimes(1);
    expect(status).not.toHaveBeenCalled();
  });

  it('falls back to Referer when Origin is absent', () => {
    const allowed = run({
      referer: 'http://localhost:3001/series/example-1',
      cookie: 'fs_access_token=abc',
    });
    expect(allowed.next).toHaveBeenCalledTimes(1);

    const foreign = run({
      referer: 'https://evil.example/page',
      cookie: 'fs_access_token=abc',
    });
    expect(foreign.next).not.toHaveBeenCalled();
    expect(foreign.status).toHaveBeenCalledWith(403);
  });

  it('never blocks safe methods', () => {
    const { next, status } = run(
      { origin: 'https://evil.example', cookie: 'fs_access_token=abc' },
      'GET',
    );

    expect(next).toHaveBeenCalledTimes(1);
    expect(status).not.toHaveBeenCalled();
  });
});
