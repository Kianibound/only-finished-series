import { Injectable } from '@nestjs/common';
import type { HealthResponse } from './health.types';

@Injectable()
export class HealthService {
  check(): HealthResponse {
    return { status: 'ok' };
  }
}
