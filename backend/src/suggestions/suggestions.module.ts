import { Module } from '@nestjs/common';
import { AdminGuard } from '../auth/guards/admin.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CommentsModule } from '../comments/comments.module';
import { TurnstileService } from '../common/turnstile.service';
import { ImportModule } from '../import/import.module';
import { MailModule } from '../mail/mail.module';
import { SuggestionRateLimiter } from './suggestion-rate-limiter';
import { SuggestionsAdminController } from './suggestions-admin.controller';
import { SuggestionsController } from './suggestions.controller';
import { SuggestionsService } from './suggestions.service';

@Module({
  imports: [CommentsModule, ImportModule, MailModule],
  controllers: [SuggestionsController, SuggestionsAdminController],
  providers: [
    SuggestionsService,
    SuggestionRateLimiter,
    TurnstileService,
    JwtAuthGuard,
    AdminGuard,
  ],
})
export class SuggestionsModule {}
