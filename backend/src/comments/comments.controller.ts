import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/auth.types';
import { CommentsService } from './comments.service';
import { CreateCommentDto } from './dto/create-comment.dto';
import { ListCommentsQueryDto } from './dto/list-comments-query.dto';
import { VoteCommentDto } from './dto/vote-comment.dto';
import type {
  CommentItem,
  CommentVoteResponse,
  MyCommentVotes,
  PaginatedCommentsResponse,
  ReportCommentResponse,
} from './comments.types';

@Controller()
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  @Get('series/:id/comments')
  list(
    @Param('id', ParseIntPipe) tmdbId: number,
    @Query() query: ListCommentsQueryDto,
  ): Promise<PaginatedCommentsResponse> {
    return this.commentsService.list(tmdbId, query);
  }

  @Get('series/:id/comments/my-votes')
  @UseGuards(JwtAuthGuard)
  listMyVotes(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) tmdbId: number,
  ): Promise<MyCommentVotes> {
    return this.commentsService.listMyVotes(user.sub, tmdbId);
  }

  @Post('series/:id/comments')
  @UseGuards(JwtAuthGuard)
  create(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) tmdbId: number,
    @Body() dto: CreateCommentDto,
    @Req() request: Request,
  ): Promise<CommentItem> {
    return this.commentsService.create(
      user.sub,
      tmdbId,
      dto.body,
      dto.isSpoiler,
      {
        ip: request.ip,
        honeypot: dto.website,
        turnstileToken: dto.turnstileToken,
      },
    );
  }

  @Post('comments/:id/report')
  @UseGuards(JwtAuthGuard)
  report(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) commentId: number,
  ): Promise<ReportCommentResponse> {
    return this.commentsService.report(user.sub, commentId);
  }

  @Post('comments/:id/vote')
  @UseGuards(JwtAuthGuard)
  vote(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) commentId: number,
    @Body() dto: VoteCommentDto,
  ): Promise<CommentVoteResponse> {
    return this.commentsService.vote(user.sub, commentId, dto.value);
  }

  @Delete('comments/:id')
  @UseGuards(JwtAuthGuard)
  remove(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) commentId: number,
  ): Promise<{ success: true }> {
    return this.commentsService.remove(user.sub, commentId);
  }
}
