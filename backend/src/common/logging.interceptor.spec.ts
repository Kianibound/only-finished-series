import { BadRequestException } from '@nestjs/common';
import { firstValueFrom, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { LoggingInterceptor } from './logging.interceptor';

function makeContext(): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({
        method: 'POST',
        originalUrl: '/series/1396/comments?page=1',
        url: '/series/1396/comments?page=1',
        body: { body: 'secret comment', password: 'hunter2' },
        headers: { authorization: 'Bearer top-secret' },
      }),
      getResponse: () => ({ statusCode: 201 }),
    }),
  } as unknown as ExecutionContext;
}

describe('LoggingInterceptor', () => {
  let writeSpy: ReturnType<typeof vi.spyOn>;
  let lines: string[];

  beforeEach(() => {
    lines = [];
    writeSpy = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk: string | Uint8Array) => {
        lines.push(String(chunk));
        return true;
      });
  });

  afterEach(() => {
    writeSpy.mockRestore();
  });

  it('logs one JSON line for a successful request', async () => {
    const interceptor = new LoggingInterceptor();
    const next = {
      handle: () => of({ ok: true }),
    } as CallHandler;

    await firstValueFrom(interceptor.intercept(makeContext(), next));

    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0]);
    expect(entry).toMatchObject({
      level: 'info',
      method: 'POST',
      path: '/series/1396/comments?page=1',
      status: 201,
    });
    expect(typeof entry.requestId).toBe('string');
    expect(typeof entry.durationMs).toBe('number');
    expect(lines[0]).not.toContain('hunter2');
    expect(lines[0]).not.toContain('top-secret');
    expect(lines[0]).not.toContain('secret comment');
  });

  it('logs status, message, and stack for an error and rethrows it', async () => {
    const interceptor = new LoggingInterceptor();
    const error = new BadRequestException('body must not be empty');
    const next = {
      handle: () => throwError(() => error),
    } as CallHandler;

    await expect(
      firstValueFrom(interceptor.intercept(makeContext(), next)),
    ).rejects.toBe(error);

    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0]);
    expect(entry).toMatchObject({
      level: 'info',
      status: 400,
      message: 'body must not be empty',
    });
    expect(entry.stack).toContain('BadRequestException');
  });
});
