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

const AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const TOKEN_URL = 'https://github.com/login/oauth/access_token';
const USER_URL = 'https://api.github.com/user';
const EMAILS_URL = 'https://api.github.com/user/emails';

interface GitHubTokenResponse {
  access_token?: string;
}

interface GitHubUser {
  id?: number;
  login?: string;
  name?: string | null;
  email?: string | null;
  avatar_url?: string | null;
}

interface GitHubEmail {
  email?: string;
  primary?: boolean;
  verified?: boolean;
}

@Injectable()
export class GitHubOAuthService implements OAuthProviderService {
  constructor(private readonly configService: ConfigService) {}

  assertConfigured(): void {
    this.getConfig();
  }

  buildAuthorizationUrl(state: string, codeChallenge: string): string {
    const config = this.getConfig();
    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      scope: 'read:user user:email',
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
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          code,
          client_id: config.clientId,
          client_secret: config.clientSecret,
          redirect_uri: config.redirectUri,
          code_verifier: codeVerifier,
        }),
      });

      if (!tokenResponse.ok) {
        throw new UnauthorizedException('GitHub code exchange failed');
      }

      const token = (await tokenResponse.json()) as GitHubTokenResponse;

      if (!token.access_token) {
        throw new UnauthorizedException('GitHub code exchange failed');
      }

      const headers = {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token.access_token}`,
        'User-Agent': 'finished-series',
      };
      const [userResponse, emailsResponse] = await Promise.all([
        fetch(USER_URL, { headers }),
        fetch(EMAILS_URL, { headers }),
      ]);

      if (!userResponse.ok || !emailsResponse.ok) {
        throw new UnauthorizedException('Could not load GitHub profile');
      }

      const user = (await userResponse.json()) as GitHubUser;
      const emails = (await emailsResponse.json()) as GitHubEmail[];

      if (!user.id) {
        throw new UnauthorizedException('Could not load GitHub profile');
      }

      const verifiedEmail = this.pickVerifiedEmail(emails);

      return {
        providerAccountId: String(user.id),
        email: verifiedEmail?.email?.trim().toLowerCase() ?? null,
        emailVerified: Boolean(verifiedEmail?.email),
        name: user.name?.trim() || user.login?.trim() || null,
        photoUrl: user.avatar_url?.trim() || null,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new BadGatewayException(
        'GitHub sign-in is temporarily unavailable',
      );
    }
  }

  private pickVerifiedEmail(emails: GitHubEmail[]): GitHubEmail | null {
    const verified = emails.filter(
      (email) => email.verified === true && Boolean(email.email?.trim()),
    );

    return (
      verified.find((email) => email.primary === true) ?? verified[0] ?? null
    );
  }

  private getConfig(): OAuthProviderConfig {
    const clientId = this.configService.get<string>('GITHUB_CLIENT_ID')?.trim();
    const clientSecret = this.configService
      .get<string>('GITHUB_CLIENT_SECRET')
      ?.trim();
    const redirectUri = this.configService
      .get<string>('GITHUB_REDIRECT_URI')
      ?.trim();

    if (!clientId || !clientSecret || !redirectUri) {
      throw new ServiceUnavailableException('GitHub login is not configured');
    }

    return { clientId, clientSecret, redirectUri };
  }
}
