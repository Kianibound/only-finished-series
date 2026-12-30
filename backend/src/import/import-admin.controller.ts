import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AccessTokenPayload } from '../auth/auth.types';
import { AdminGuard } from '../auth/guards/admin.guard';
import { AuditLogService } from '../common/audit-log.service';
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
  constructor(
    private readonly importJobService: ImportJobService,
    private readonly auditLog: AuditLogService,
  ) {}

  @Get('status')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  status(): Promise<ImportJobStatusResponse> {
    return this.importJobService.getStatus();
  }

  /** Weekly check: finales from the last 14 days. */
  @Post('weekly')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 10 * 60_000 } })
  async startWeekly(
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<ImportJobStatusResponse> {
    const result = await this.importJobService.start('weekly');
    await this.auditLog.record(user.sub, 'import.weekly', 'import_job');
    return result;
  }

  /** Deeper search: 180-day window, capped per run (see job service). */
  @Post('deeper')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 10 * 60_000 } })
  async startDeeper(
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<ImportJobStatusResponse> {
    const result = await this.importJobService.start('deeper');
    await this.auditLog.record(user.sub, 'import.deeper', 'import_job');
    return result;
  }

  /**
   * Good finished series sweep (import:good): every Ended and
   * Canceled series rated 7+ with 100+ TMDB votes, most-voted first,
   * up to 300 new candidates checked per run; the rest is
   * checkpointed for Resume. Shares the CLI's checkpoint file.
   */
  @Post('good')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 10 * 60_000 } })
  async startGood(
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<ImportJobStatusResponse> {
    const result = await this.importJobService.start('good');
    await this.auditLog.record(user.sub, 'import.good', 'import_job');
    return result;
  }

  /**
   * Dry run of the good-finished sweep: discovery + counts only.
   * Imports nothing, writes nothing, saves no checkpoint.
   */
  @Post('good-dry-run')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 10 * 60_000 } })
  async startGoodDryRun(
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<ImportJobStatusResponse> {
    const result = await this.importJobService.start('good-dry-run');
    await this.auditLog.record(user.sub, 'import.good-dry-run', 'import_job');
    return result;
  }

  /**
   * Pause the running job at its next safe point. The job lands in
   * `paused` with its unfinished ids checkpointed; Resume continues.
   */
  @Post('pause')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 30, ttl: 10 * 60_000 } })
  async pause(
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<ImportJobStatusResponse> {
    const result = await this.importJobService.pause();
    await this.auditLog.record(user.sub, 'import.pause', 'import_job');
    return result;
  }

  /** Resume the checkpoint's remaining ids. */
  @Post('resume')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 10 * 60_000 } })
  async startResume(
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<ImportJobStatusResponse> {
    const result = await this.importJobService.start('resume');
    await this.auditLog.record(user.sub, 'import.resume', 'import_job');
    return result;
  }
}
