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
import { CommentsService } from './comments.service';
import { ListAdminCommentsQueryDto } from './dto/list-admin-comments-query.dto';
import type { AdminCommentsResponse } from './comments.types';

@Controller('admin/comments')
@UseGuards(AdminGuard)
export class CommentsAdminController {
  constructor(
    private readonly commentsService: CommentsService,
    private readonly auditLog: AuditLogService,
  ) {}

  @Get()
  list(
    @Query() query: ListAdminCommentsQueryDto,
  ): Promise<AdminCommentsResponse> {
    return this.commentsService.listForAdmin(query);
  }

  @Post(':id/hide')
  @HttpCode(HttpStatus.OK)
  async hide(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) commentId: number,
  ): Promise<{ success: true; isHidden: boolean }> {
    const result = await this.commentsService.setHidden(commentId, true);
    await this.auditLog.record(user.sub, 'comment.hide', 'comment', commentId);
    return result;
  }

  @Post(':id/unhide')
  @HttpCode(HttpStatus.OK)
  async unhide(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) commentId: number,
  ): Promise<{ success: true; isHidden: boolean }> {
    const result = await this.commentsService.setHidden(commentId, false);
    await this.auditLog.record(
      user.sub,
      'comment.unhide',
      'comment',
      commentId,
    );
    return result;
  }
}
