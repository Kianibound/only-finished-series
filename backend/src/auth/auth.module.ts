import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { UsersModule } from '../users/users.module';
import { PuzzlesModule } from '../puzzles/puzzles.module';
import { TurnstileService } from '../common/turnstile.service';
import { AdminService } from './admin.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GitHubOAuthService } from './github-oauth.service';
import { GoogleOAuthService } from './google-oauth.service';
import { OAuthService } from './oauth.service';

@Module({
  imports: [UsersModule, PuzzlesModule, MailModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AdminService,
    OAuthService,
    GoogleOAuthService,
    GitHubOAuthService,
    TurnstileService,
  ],
  exports: [AuthService],
})
export class AuthModule {}
