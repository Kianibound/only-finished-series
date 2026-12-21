import { timingSafeEqual } from 'node:crypto';
import {
  Controller,
  Get,
  Headers,
  HttpStatus,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { HealthService } from './health.service';
import type { HealthDbResponse, HealthResponse } from './health.types';

function secretMatches(
  provided: string | undefined,
  expected: string,
): boolean {
  if (!provided || !expected) {
    return false;
  }

  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);

  return (
    providedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(providedBuffer, expectedBuffer)
  );
}

@Controller('health')
export class HealthController {
  constructor(
    private readonly healthService: HealthService,
    private readonly configService: ConfigService,
  ) {}

  /** Public, minimal: enough for an uptime monitor. */
  @Get()
  check(): HealthResponse {
    return this.healthService.check();
  }

  /**
   * Database health runs a query and reveals DB state, so it needs
   * the HEALTH_CHECK_SECRET header. Closed (401) when the secret is
   * not configured.
   */
  @Get('db')
  async checkDatabase(
    @Headers('x-health-secret') providedSecret: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<HealthDbResponse> {
    const expectedSecret =
      this.configService.get<string>('HEALTH_CHECK_SECRET')?.trim() ?? '';

    if (!secretMatches(providedSecret, expectedSecret)) {
      throw new UnauthorizedException('Unauthorized');
    }

    const healthy = await this.healthService.checkDatabase();

    if (!healthy) {
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
      return { status: 'error' };
    }

    return { status: 'ok' };
  }
}
