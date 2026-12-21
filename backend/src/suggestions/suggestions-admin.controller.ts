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
import { ListAdminSuggestionsQueryDto } from './dto/list-admin-suggestions-query.dto';
import { SuggestionsService } from './suggestions.service';
import type { AdminSuggestionsResponse } from './suggestions.types';

@Controller('admin/suggestions')
@UseGuards(AdminGuard)
export class SuggestionsAdminController {
  constructor(
    private readonly suggestionsService: SuggestionsService,
    private readonly auditLog: AuditLogService,
  ) {}

  @Get()
  list(
    @Query() query: ListAdminSuggestionsQueryDto,
  ): Promise<AdminSuggestionsResponse> {
    return this.suggestionsService.listForAdmin(query);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  async approve(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) suggestionId: number,
  ): Promise<{ success: true; tmdbId: number }> {
    const result = await this.suggestionsService.approve(suggestionId);
    await this.auditLog.record(
      user.sub,
      'suggestion.approve',
      'suggestion',
      suggestionId,
    );
    return result;
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  async reject(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', ParseIntPipe) suggestionId: number,
  ): Promise<{ success: true }> {
    const result = await this.suggestionsService.reject(suggestionId);
    await this.auditLog.record(
      user.sub,
      'suggestion.reject',
      'suggestion',
      suggestionId,
    );
    return result;
  }
}
