import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GitHubOAuthService } from './github-oauth.service';
import { GoogleOAuthService } from './google-oauth.service';
import { OAuthService } from './oauth.service';

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    OAuthService,
    GoogleOAuthService,
    GitHubOAuthService,
  ],
  exports: [AuthService],
})
export class AuthModule {}
