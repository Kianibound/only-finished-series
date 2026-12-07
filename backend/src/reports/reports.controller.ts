import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AccessTokenPayload } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { CreateReportDto } from './dto/create-report.dto';
import type { MyReportQueryDto } from './dto/my-report-query.dto';
import { ReportsService } from './reports.service';
import type { CreateReportResponse, MyReportResponse } from './reports.types';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  create(
    @CurrentUser() user: AccessTokenPayload,
    @Body() dto: CreateReportDto,
  ): Promise<CreateReportResponse> {
    return this.reportsService.create(user.sub, dto);
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard)
  myReport(
    @CurrentUser() user: AccessTokenPayload,
    @Query() query: MyReportQueryDto,
  ): Promise<MyReportResponse> {
    return this.reportsService.myReport(user.sub, query);
  }
}
