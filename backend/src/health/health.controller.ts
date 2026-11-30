import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import { HealthService } from './health.service';
import type { HealthDbResponse, HealthResponse } from './health.types';

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  check(): HealthResponse {
    return this.healthService.check();
  }

  @Get('db')
  async checkDatabase(
    @Res({ passthrough: true }) response: Response,
  ): Promise<HealthDbResponse> {
    const healthy = await this.healthService.checkDatabase();

    if (!healthy) {
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
      return { status: 'error' };
    }

    return { status: 'ok' };
  }
}
