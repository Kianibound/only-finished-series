import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AdminGuard } from '../auth/guards/admin.guard';
import {
  ImportJobService,
  type ImportJobStatusResponse,
} from './import-job.service';

/**
 * Admin Import modal endpoints. Same AdminGuard as the comments /
 * reports / suggestions admin controllers. Starting a job returns 202
 * with the job status; the modal then polls GET status. One job at a
 * time — a second start while one runs is a 409.
 */
@Controller('admin/import')
@UseGuards(AdminGuard)
export class ImportAdminController {
  constructor(private readonly importJobService: ImportJobService) {}

  @Get('status')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  status(): Promise<ImportJobStatusResponse> {
    return this.importJobService.getStatus();
  }

  /** Weekly check: finales from the last 14 days. */
  @Post('weekly')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 10 * 60_000 } })
  startWeekly(): Promise<ImportJobStatusResponse> {
    return this.importJobService.start('weekly');
  }

  /** Deeper search: same pipeline, bounded 180-day window. */
  @Post('deeper')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 10 * 60_000 } })
  startDeeper(): Promise<ImportJobStatusResponse> {
    return this.importJobService.start('deeper');
  }

  /** Resume the checkpoint's remaining ids. */
  @Post('resume')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 10 * 60_000 } })
  startResume(): Promise<ImportJobStatusResponse> {
    return this.importJobService.start('resume');
  }
}
