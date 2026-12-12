import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AccessTokenPayload } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { CreateReportDto } from './dto/create-report.dto';
import { MyReportQueryDto } from './dto/my-report-query.dto';
import { ReportsService } from './reports.service';
import type { CreateReportResponse, MyReportResponse } from './reports.types';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  /**
   * Guests may report too: the modal collects a reason and an email, so no
   * account is needed. A valid session still links the report to the user.
   * The throttle caps bursts per IP on top of the daily per-reporter limit.
   */
  @Post()
  @UseGuards(OptionalJwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  create(
    @CurrentUser() user: AccessTokenPayload | undefined,
    @Body() dto: CreateReportDto,
    @Req() request: Request,
  ): Promise<CreateReportResponse> {
    return this.reportsService.create(
      user
        ? { userId: user.sub, accountEmail: user.email }
        : { userId: null, accountEmail: null },
      dto,
      request.ip,
    );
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
