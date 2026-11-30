import { HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

describe('HealthService', () => {
  const queryRaw = vi.fn();
  const prisma = { $queryRaw: queryRaw } as unknown as PrismaService;
  const service = new HealthService(prisma);

  it('reports a healthy database when SELECT 1 succeeds', async () => {
    queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    await expect(service.checkDatabase()).resolves.toBe(true);
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });

  it('reports an unhealthy database when the query rejects', async () => {
    queryRaw.mockRejectedValue(new Error('connection refused'));

    await expect(service.checkDatabase()).resolves.toBe(false);
  });
});

describe('HealthController database check', () => {
  const status = vi.fn();
  const response = { status } as unknown as Response;

  function makeController(healthy: boolean): HealthController {
    const healthService = {
      check: () => ({ status: 'ok' }),
      checkDatabase: () => Promise.resolve(healthy),
    } as unknown as HealthService;

    return new HealthController(healthService);
  }

  it('returns 200 {status:"ok"} when the database responds', async () => {
    const controller = makeController(true);

    await expect(controller.checkDatabase(response)).resolves.toEqual({
      status: 'ok',
    });
    expect(status).not.toHaveBeenCalled();
  });

  it('returns 503 {status:"error"} when the database is down', async () => {
    const controller = makeController(false);

    await expect(controller.checkDatabase(response)).resolves.toEqual({
      status: 'error',
    });
    expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
  });
});
