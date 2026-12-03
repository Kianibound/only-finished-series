import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/auth.types';
import { UpsertVerdictDto } from './dto/upsert-verdict.dto';
import { VerdictsService } from './verdicts.service';
import type {
  MyVerdictResponse,
  SaveVerdictResponse,
  VerdictStatsResponse,
} from './verdicts.types';

@Controller()
export class VerdictsController {
  constructor(private readonly verdictsService: VerdictsService) {}

  @Put('series/:id/verdict')
  @UseGuards(JwtAuthGuard)
  save(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) tmdbId: number,
    @Body() dto: UpsertVerdictDto,
  ): Promise<SaveVerdictResponse> {
    return this.verdictsService.save(user.sub, tmdbId, dto.score);
  }

  @Get('series/:id/verdict')
  @UseGuards(JwtAuthGuard)
  getMine(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) tmdbId: number,
  ): Promise<MyVerdictResponse> {
    return this.verdictsService.getMine(user.sub, tmdbId);
  }

  @Get('series/:id/verdicts')
  stats(
    @Param('id', ParseIntPipe) tmdbId: number,
  ): Promise<VerdictStatsResponse> {
    return this.verdictsService.stats(tmdbId);
  }

  @Delete('series/:id/verdict')
  @UseGuards(JwtAuthGuard)
  remove(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) tmdbId: number,
  ): Promise<{ success: true }> {
    return this.verdictsService.remove(user.sub, tmdbId);
  }
}
