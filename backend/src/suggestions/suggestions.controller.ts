import { Body, Controller, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { CreateSuggestionDto } from './dto/create-suggestion.dto';
import { SuggestionsService } from './suggestions.service';
import type { CreateSuggestionResponse } from './suggestions.types';

@Controller('suggestions')
export class SuggestionsController {
  constructor(private readonly suggestionsService: SuggestionsService) {}

  @Post()
  create(
    @Body() dto: CreateSuggestionDto,
    @Req() request: Request,
  ): Promise<CreateSuggestionResponse> {
    return this.suggestionsService.create(dto, request.ip);
  }
}
