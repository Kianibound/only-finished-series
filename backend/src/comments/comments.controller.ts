import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/auth.types';
import { CommentsService } from './comments.service';
import { CreateCommentDto } from './dto/create-comment.dto';
import { ListCommentsQueryDto } from './dto/list-comments-query.dto';
import type { CommentItem, PaginatedCommentsResponse } from './comments.types';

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

  @Post('series/:id/comments')
  @UseGuards(JwtAuthGuard)
  create(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) tmdbId: number,
    @Body() dto: CreateCommentDto,
  ): Promise<CommentItem> {
    return this.commentsService.create(
      user.sub,
      tmdbId,
      dto.body,
      dto.isSpoiler,
    );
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
