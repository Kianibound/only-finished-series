import {
  BadGatewayException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  OAuthProfile,
  OAuthProviderConfig,
  OAuthProviderService,
} from './oauth.types';

const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';

interface GoogleTokenResponse {
  access_token?: string;
}

interface GoogleUserInfo {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string | null;
}

@Injectable()
export class GoogleOAuthService implements OAuthProviderService {
  constructor(private readonly configService: ConfigService) {}

  assertConfigured(): void {
    this.getConfig();
  }

  buildAuthorizationUrl(state: string, codeChallenge: string): string {
    const config = this.getConfig();
    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    return `${AUTHORIZE_URL}?${params.toString()}`;
  }

  async exchangeCode(
    code: string,
    codeVerifier: string,
  ): Promise<OAuthProfile> {
    const config = this.getConfig();

    try {
      const tokenResponse = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          code,
          client_id: config.clientId,
          client_secret: config.clientSecret,
          redirect_uri: config.redirectUri,
          grant_type: 'authorization_code',
          code_verifier: codeVerifier,
        }),
      });

      if (!tokenResponse.ok) {
        throw new UnauthorizedException('Google code exchange failed');
      }

      const token = (await tokenResponse.json()) as GoogleTokenResponse;

      if (!token.access_token) {
        throw new UnauthorizedException('Google code exchange failed');
      }

      const profileResponse = await fetch(USERINFO_URL, {
        headers: {
          Authorization: `Bearer ${token.access_token}`,
        },
      });

      if (!profileResponse.ok) {
        throw new UnauthorizedException('Could not load Google profile');
      }

      const profile = (await profileResponse.json()) as GoogleUserInfo;

      if (!profile.sub) {
        throw new UnauthorizedException('Could not load Google profile');
      }

      return {
        providerAccountId: profile.sub,
        email: profile.email?.trim().toLowerCase() ?? null,
        emailVerified: profile.email_verified === true,
        name: profile.name?.trim() || null,
        photoUrl: profile.picture?.trim() || null,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new BadGatewayException(
        'Google sign-in is temporarily unavailable',
      );
    }
  }

  private getConfig(): OAuthProviderConfig {
    const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID')?.trim();
    const clientSecret = this.configService
      .get<string>('GOOGLE_CLIENT_SECRET')
      ?.trim();
    const redirectUri = this.configService
      .get<string>('GOOGLE_REDIRECT_URI')
      ?.trim();

    if (!clientId || !clientSecret || !redirectUri) {
      throw new ServiceUnavailableException('Google login is not configured');
    }

    return { clientId, clientSecret, redirectUri };
  }
}
