import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AccessTokenPayload } from '../auth/auth.types';
import { AdminGuard } from '../auth/guards/admin.guard';
import { AuditLogService } from '../common/audit-log.service';
import { ListAdminReportsQueryDto } from './dto/list-admin-reports-query.dto';
import { ReportsService } from './reports.service';
import type { AdminReportsResponse } from './reports.types';

@Controller('admin/reports')
@UseGuards(AdminGuard)
export class ReportsAdminController {
  constructor(
    private readonly reportsService: ReportsService,
    private readonly auditLog: AuditLogService,
  ) {}

  @Get()
  list(
    @Query() query: ListAdminReportsQueryDto,
  ): Promise<AdminReportsResponse> {
    return this.reportsService.listForAdmin(query);
  }

  @Post(':id/hide')
  @HttpCode(HttpStatus.OK)
  async hide(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) reportId: number,
  ): Promise<{ success: true }> {
    const result = await this.reportsService.hide(reportId);
    await this.auditLog.record(user.sub, 'report.hide', 'report', reportId);
    return result;
  }

  @Post(':id/dismiss')
  @HttpCode(HttpStatus.OK)
  async dismiss(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) reportId: number,
  ): Promise<{ success: true }> {
    const result = await this.reportsService.dismiss(reportId);
    await this.auditLog.record(user.sub, 'report.dismiss', 'report', reportId);
    return result;
  }
}
