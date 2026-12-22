import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { OAuthProvider } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { randomStarterAvatar } from '../users/avatar.constants';
import type { UserProfile } from '../users/users.types';
import { AuthService } from './auth.service';
import type { AuthSession } from './auth.types';
import { GitHubOAuthService } from './github-oauth.service';
import { GoogleOAuthService } from './google-oauth.service';
import type { OAuthProfile, OAuthProviderService } from './oauth.types';

const STATE_TTL_MS = 10 * 60 * 1000;

export interface OAuthAuthorizationStart {
  url: string;
  state: string;
}

function pkceChallenge(codeVerifier: string): string {
  return createHash('sha256').update(codeVerifier).digest('base64url');
}

function stateMatchesCookie(
  state: string,
  stateCookie: string | undefined,
): boolean {
  if (!stateCookie) {
    return false;
  }

  const stateBuffer = Buffer.from(state);
  const cookieBuffer = Buffer.from(stateCookie);

  return (
    stateBuffer.length === cookieBuffer.length &&
    timingSafeEqual(stateBuffer, cookieBuffer)
  );
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

@Injectable()
export class OAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly googleOAuth: GoogleOAuthService,
    private readonly gitHubOAuth: GitHubOAuthService,
  ) {}

  async getAuthorizationUrl(
    provider: OAuthProvider,
  ): Promise<OAuthAuthorizationStart> {
    const service = this.providerService(provider);
    service.assertConfigured();

    const state = randomBytes(32).toString('base64url');
    const codeVerifier = randomBytes(32).toString('base64url');
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.oAuthState.deleteMany({
        where: { expiresAt: { lt: now } },
      }),
      this.prisma.oAuthState.create({
        data: {
          state,
          provider,
          codeVerifier,
          expiresAt: new Date(now.getTime() + STATE_TTL_MS),
        },
      }),
    ]);

    return {
      url: service.buildAuthorizationUrl(state, pkceChallenge(codeVerifier)),
      state,
    };
  }

  async handleCallback(
    provider: OAuthProvider,
    code: string,
    state: string,
    stateCookie: string | undefined,
  ): Promise<AuthSession> {
    const service = this.providerService(provider);
    service.assertConfigured();

    // The state must match the cookie set in the browser that
    // started the flow; otherwise this is a login CSRF attempt.
    if (!stateMatchesCookie(state, stateCookie)) {
      throw new UnauthorizedException('Invalid or expired OAuth state');
    }

    const storedState = await this.prisma.oAuthState.findUnique({
      where: { state },
    });

    if (
      !storedState ||
      storedState.provider !== provider ||
      storedState.expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException('Invalid or expired OAuth state');
    }

    await this.prisma.oAuthState.delete({ where: { id: storedState.id } });

    if (!storedState.codeVerifier) {
      throw new UnauthorizedException('Invalid or expired OAuth state');
    }

    const profile = await service.exchangeCode(code, storedState.codeVerifier);

    if (!profile.email || !profile.emailVerified) {
      throw new UnauthorizedException('Provider account has no verified email');
    }

    const user = await this.findOrCreateUser(provider, profile);

    // Signing in through a provider with a verified email also
    // verifies a pre-existing password account with the same email.
    await this.prisma.user.updateMany({
      where: { id: user.id, emailVerifiedAt: null },
      data: { emailVerifiedAt: new Date() },
    });

    return this.authService.createSessionForUser(user);
  }

  private providerService(provider: OAuthProvider): OAuthProviderService {
    return provider === 'GOOGLE' ? this.googleOAuth : this.gitHubOAuth;
  }

  private async findOrCreateUser(
    provider: OAuthProvider,
    profile: OAuthProfile,
  ): Promise<UserProfile> {
    const email = profile.email?.trim().toLowerCase();

    if (!email) {
      throw new UnauthorizedException('Provider account has no verified email');
    }

    const existingAccount = await this.findAccount(
      provider,
      profile.providerAccountId,
    );

    if (existingAccount) {
      if (existingAccount.photoUrl !== profile.photoUrl) {
        await this.prisma.oAuthAccount.update({
          where: {
            provider_providerAccountId: {
              provider,
              providerAccountId: profile.providerAccountId,
            },
          },
          data: { photoUrl: profile.photoUrl },
        });
      }

      return existingAccount.user;
    }

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
    });

    if (existingUser) {
      await this.linkAccount(
        provider,
        profile.providerAccountId,
        existingUser.id,
        profile.photoUrl,
      );

      return existingUser;
    }

    try {
      return await this.prisma.user.create({
        data: {
          email,
          passwordHash: null,
          name: profile.name ?? 'Reader',
          // Provider email is verified (checked in handleCallback).
          emailVerifiedAt: new Date(),
          avatarSource: 'starter',
          avatarStarter: randomStarterAvatar(),
          oauthAccounts: {
            create: {
              provider,
              providerAccountId: profile.providerAccountId,
              photoUrl: profile.photoUrl,
            },
          },
        },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          createdAt: true,
        },
      });
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }

      const account = await this.findAccount(
        provider,
        profile.providerAccountId,
      );

      if (account) {
        return account.user;
      }

      const user = await this.prisma.user.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          createdAt: true,
        },
      });

      if (user) {
        return user;
      }

      throw error;
    }
  }

  private async findAccount(
    provider: OAuthProvider,
    providerAccountId: string,
  ): Promise<{ user: UserProfile; photoUrl: string | null } | null> {
    const account = await this.prisma.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: { provider, providerAccountId },
      },
      select: {
        photoUrl: true,
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            createdAt: true,
          },
        },
      },
    });

    if (!account) {
      return null;
    }

    return { user: account.user, photoUrl: account.photoUrl };
  }

  private async linkAccount(
    provider: OAuthProvider,
    providerAccountId: string,
    userId: number,
    photoUrl: string | null,
  ): Promise<void> {
    try {
      await this.prisma.oAuthAccount.create({
        data: { provider, providerAccountId, userId, photoUrl },
      });
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }

      await this.prisma.oAuthAccount.update({
        where: {
          provider_providerAccountId: { provider, providerAccountId },
        },
        data: { photoUrl },
      });
    }
  }
}
