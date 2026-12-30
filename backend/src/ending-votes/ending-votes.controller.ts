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
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/auth.types';
import { UpsertEndingVoteDto } from './dto/upsert-ending-vote.dto';
import { EndingVotesService } from './ending-votes.service';
import type { EndingVoteSummary, MyEndingVoteResponse } from './ending-votes';

/**
 * Routes are keyed by tmdbId, like verdicts. Mutations carry the same
 * 30/min per-IP throttle as the other small write endpoints
 * (watch-goal, picks) on top of the global throttler; verdicts rely
 * on the global limit alone, and a vote edit is cheap to cap tighter.
 */
@Controller()
export class EndingVotesController {
  constructor(private readonly endingVotesService: EndingVotesService) {}

  @Get('series/:id/ending-votes')
  summary(
    @Param('id', ParseIntPipe) tmdbId: number,
  ): Promise<EndingVoteSummary> {
    return this.endingVotesService.summary(tmdbId);
  }

  @Get('series/:id/ending-votes/me')
  @UseGuards(JwtAuthGuard)
  getMine(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) tmdbId: number,
  ): Promise<MyEndingVoteResponse> {
    return this.endingVotesService.getMine(user.sub, tmdbId);
  }

  @Put('series/:id/ending-votes')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  save(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) tmdbId: number,
    @Body() dto: UpsertEndingVoteDto,
  ): Promise<EndingVoteSummary> {
    return this.endingVotesService.save(user.sub, tmdbId, dto);
  }

  @Delete('series/:id/ending-votes')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  remove(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) tmdbId: number,
  ): Promise<{ success: true }> {
    return this.endingVotesService.remove(user.sub, tmdbId);
  }
}
