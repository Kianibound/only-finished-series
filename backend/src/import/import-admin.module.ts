import { Module } from '@nestjs/common';
import { AdminGuard } from '../auth/guards/admin.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ImportAdminController } from './import-admin.controller';
import { ImportJobService } from './import-job.service';
import { ImportModule } from './import.module';

/**
 * Admin Import modal wiring, kept separate from ImportModule: the CLI
 * import scripts boot ImportModule as a standalone application context
 * where JwtService (needed by AdminGuard) is not registered, so the
 * guarded controller must only exist in the HTTP app.
 */
@Module({
  imports: [ImportModule],
  controllers: [ImportAdminController],
  providers: [AdminGuard, JwtAuthGuard, ImportJobService],
})
export class ImportAdminModule {}
