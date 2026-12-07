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
import { AdminGuard } from '../auth/guards/admin.guard';
import type { ListAdminReportsQueryDto } from './dto/list-admin-reports-query.dto';
import { ReportsService } from './reports.service';
import type { AdminReportsResponse } from './reports.types';

@Controller('admin/reports')
@UseGuards(AdminGuard)
export class ReportsAdminController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get()
  list(
    @Query() query: ListAdminReportsQueryDto,
  ): Promise<AdminReportsResponse> {
    return this.reportsService.listForAdmin(query);
  }

  @Post(':id/hide')
  @HttpCode(HttpStatus.OK)
  hide(
    @Param('id', ParseIntPipe) reportId: number,
  ): Promise<{ success: true }> {
    return this.reportsService.hide(reportId);
  }

  @Post(':id/dismiss')
  @HttpCode(HttpStatus.OK)
  dismiss(
    @Param('id', ParseIntPipe) reportId: number,
  ): Promise<{ success: true }> {
    return this.reportsService.dismiss(reportId);
  }
}
