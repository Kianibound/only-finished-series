import { Module } from '@nestjs/common';
import { AdminGuard } from '../auth/guards/admin.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { ImportModule } from '../import/import.module';
import { ReportRateLimiter } from './report-rate-limiter';
import { ReportsAdminController } from './reports-admin.controller';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [ImportModule],
  controllers: [ReportsController, ReportsAdminController],
  providers: [
    ReportsService,
    ReportRateLimiter,
    JwtAuthGuard,
    OptionalJwtAuthGuard,
    AdminGuard,
  ],
})
export class ReportsModule {}
