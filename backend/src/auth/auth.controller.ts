import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { UserProfile } from '../users/users.types';
import { PuzzlesService } from '../puzzles/puzzles.service';
import {
  clearAuthCookies,
  clearOAuthStateCookie,
  setAuthCookies,
  setOAuthStateCookie,
} from './auth.cookies';
import { OAUTH_STATE_COOKIE, REFRESH_TOKEN_COOKIE } from './auth.constants';
import { AuthService } from './auth.service';
import type { CookieRequest } from './auth.types';
import { LoginDto } from './dto/login.dto';
import { AdminLoginDto } from './dto/admin-login.dto';
import { OAuthCallbackDto } from './dto/oauth-callback.dto';
import { RegisterDto } from './dto/register.dto';
import { OAuthService } from './oauth.service';

@Controller('auth')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly oauthService: OAuthService,
    private readonly puzzlesService: PuzzlesService,
  ) {}

  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ user: UserProfile }> {
    const session = await this.authService.register(dto);
    setAuthCookies(response, session);
    await this.puzzlesService.claimGuestAttempts(
      session.user.id,
      dto.guestToken,
    );

    return { user: session.user };
  }

  @Post('google')
  async google(
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ url: string }> {
    const start = await this.oauthService.getAuthorizationUrl('GOOGLE');
    setOAuthStateCookie(response, start.state);
    return { url: start.url };
  }

  @Post('google/callback')
  async googleCallback(
    @Body() dto: OAuthCallbackDto,
    @Req() request: CookieRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ user: UserProfile }> {
    const session = await this.oauthService.handleCallback(
      'GOOGLE',
      dto.code,
      dto.state,
      request.cookies[OAUTH_STATE_COOKIE],
    );
    clearOAuthStateCookie(response);
    setAuthCookies(response, session);
    await this.puzzlesService.claimGuestAttempts(
      session.user.id,
      dto.guestToken,
    );

    return { user: session.user };
  }

  @Post('github')
  async github(
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ url: string }> {
    const start = await this.oauthService.getAuthorizationUrl('GITHUB');
    setOAuthStateCookie(response, start.state);
    return { url: start.url };
  }

  @Post('github/callback')
  async githubCallback(
    @Body() dto: OAuthCallbackDto,
    @Req() request: CookieRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ user: UserProfile }> {
    const session = await this.oauthService.handleCallback(
      'GITHUB',
      dto.code,
      dto.state,
      request.cookies[OAUTH_STATE_COOKIE],
    );
    clearOAuthStateCookie(response);
    setAuthCookies(response, session);
    await this.puzzlesService.claimGuestAttempts(
      session.user.id,
      dto.guestToken,
    );

    return { user: session.user };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ user: UserProfile }> {
    const session = await this.authService.login(dto);
    setAuthCookies(response, session);

    return { user: session.user };
  }

  @Post('admin-login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  async adminLogin(
    @Body() dto: AdminLoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ user: UserProfile; rememberMe: boolean }> {
    const session = await this.authService.adminLogin(dto);
    setAuthCookies(response, session, {
      persistentRefreshCookie: dto.rememberMe === true,
    });

    return { user: session.user, rememberMe: dto.rememberMe === true };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() request: CookieRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ user: UserProfile }> {
    const refreshToken = request.cookies[REFRESH_TOKEN_COOKIE];

    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is missing');
    }

    const session = await this.authService.refresh(refreshToken);
    setAuthCookies(response, session);

    return { user: session.user };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() request: CookieRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ success: true }> {
    await this.authService.logout(request.cookies[REFRESH_TOKEN_COOKIE]);
    clearAuthCookies(response);

    return { success: true };
  }
}
