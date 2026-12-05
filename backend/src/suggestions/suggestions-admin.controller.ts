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
import { ListAdminSuggestionsQueryDto } from './dto/list-admin-suggestions-query.dto';
import { SuggestionsService } from './suggestions.service';
import type { AdminSuggestionsResponse } from './suggestions.types';

@Controller('admin/suggestions')
@UseGuards(AdminGuard)
export class SuggestionsAdminController {
  constructor(private readonly suggestionsService: SuggestionsService) {}

  @Get()
  list(
    @Query() query: ListAdminSuggestionsQueryDto,
  ): Promise<AdminSuggestionsResponse> {
    return this.suggestionsService.listForAdmin(query);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  approve(
    @Param('id', ParseIntPipe) suggestionId: number,
  ): Promise<{ success: true; tmdbId: number }> {
    return this.suggestionsService.approve(suggestionId);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  reject(
    @Param('id', ParseIntPipe) suggestionId: number,
  ): Promise<{ success: true }> {
    return this.suggestionsService.reject(suggestionId);
  }
}
