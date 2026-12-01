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
import { CommentsService } from './comments.service';
import { ListAdminCommentsQueryDto } from './dto/list-admin-comments-query.dto';
import type { AdminCommentsResponse } from './comments.types';

@Controller('admin/comments')
@UseGuards(AdminGuard)
export class CommentsAdminController {
  constructor(private readonly commentsService: CommentsService) {}

  @Get()
  list(
    @Query() query: ListAdminCommentsQueryDto,
  ): Promise<AdminCommentsResponse> {
    return this.commentsService.listForAdmin(query);
  }

  @Post(':id/hide')
  @HttpCode(HttpStatus.OK)
  hide(
    @Param('id', ParseIntPipe) commentId: number,
  ): Promise<{ success: true; isHidden: boolean }> {
    return this.commentsService.setHidden(commentId, true);
  }

  @Post(':id/unhide')
  @HttpCode(HttpStatus.OK)
  unhide(
    @Param('id', ParseIntPipe) commentId: number,
  ): Promise<{ success: true; isHidden: boolean }> {
    return this.commentsService.setHidden(commentId, false);
  }
}
