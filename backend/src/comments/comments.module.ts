import { Module } from '@nestjs/common';
import { AdminGuard } from '../auth/guards/admin.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TurnstileService } from '../common/turnstile.service';
import { CommentRateLimiter } from './comment-rate-limiter';
import { CommentsAdminController } from './comments-admin.controller';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';
import { SpamFilterService } from './spam-filter.service';

@Module({
  controllers: [CommentsController, CommentsAdminController],
  providers: [
    CommentsService,
    CommentRateLimiter,
    SpamFilterService,
    TurnstileService,
    JwtAuthGuard,
    AdminGuard,
  ],
  exports: [SpamFilterService],
})
export class CommentsModule {}
