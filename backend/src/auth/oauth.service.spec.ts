import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import type { AuthService } from './auth.service';
import type { AuthSession } from './auth.types';
import type { GitHubOAuthService } from './github-oauth.service';
import type { GoogleOAuthService } from './google-oauth.service';
import type { OAuthProfile } from './oauth.types';
import { OAuthService } from './oauth.service';

const profile: OAuthProfile = {
  providerAccountId: 'provider-1',
  email: 'Reader@Example.com',
  emailVerified: true,
  name: 'Reader',
  photoUrl: 'https://provider.example/photo.jpg',
};

const user = {
  id: 7,
  email: 'reader@example.com',
  name: 'Reader',
  role: 'USER' as const,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
};

const session: AuthSession = {
  user,
  accessToken: 'access',
  refreshToken: 'refresh',
  accessTokenTtlSeconds: 900,
  refreshTokenTtlSeconds: 604800,
};

describe('OAuthService', () => {
  const stateFindUnique = vi.fn();
  const stateDelete = vi.fn();
  const stateCreate = vi.fn();
  const stateDeleteMany = vi.fn();
  const accountFindUnique = vi.fn();
  const accountCreate = vi.fn();
  const accountUpdate = vi.fn();
  const userFindUnique = vi.fn();
  const userCreate = vi.fn();
  const userUpdateMany = vi.fn();
  const transaction = vi.fn(async (operations: unknown[]) =>
    Promise.all(operations),
  );
  const createSessionForUser = vi.fn();
  const google = {
    assertConfigured: vi.fn(),
    buildAuthorizationUrl: vi.fn<(state: string, challenge: string) => string>(
      () => 'https://google.example/auth',
    ),
    exchangeCode: vi.fn(),
  };
  const github = {
    assertConfigured: vi.fn(),
    buildAuthorizationUrl: vi.fn<(state: string, challenge: string) => string>(
      () => 'https://github.example/auth',
    ),
    exchangeCode: vi.fn(),
  };

  const prisma = {
    $transaction: transaction,
    oAuthState: {
      findUnique: stateFindUnique,
      delete: stateDelete,
      create: stateCreate,
      deleteMany: stateDeleteMany,
    },
    oAuthAccount: {
      findUnique: accountFindUnique,
      create: accountCreate,
      update: accountUpdate,
    },
    user: {
      findUnique: userFindUnique,
      create: userCreate,
      updateMany: userUpdateMany,
    },
  } as unknown as PrismaService;

  const authService = {
    createSessionForUser,
  } as unknown as AuthService;

  const service = new OAuthService(
    prisma,
    authService,
    google as unknown as GoogleOAuthService,
    github as unknown as GitHubOAuthService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    stateCreate.mockResolvedValue({});
    stateDeleteMany.mockResolvedValue({ count: 0 });
    stateDelete.mockResolvedValue({});
    createSessionForUser.mockResolvedValue(session);
    userUpdateMany.mockResolvedValue({ count: 0 });
  });

  function storedState(provider: 'GOOGLE' | 'GITHUB' = 'GOOGLE') {
    stateFindUnique.mockResolvedValue({
      id: 1,
      provider,
      codeVerifier: 'verifier-123',
      expiresAt: new Date(Date.now() + 60_000),
    });
  }

  it('creates a state and returns the provider authorization URL', async () => {
    const start = await service.getAuthorizationUrl('GOOGLE');

    expect(start.url).toBe('https://google.example/auth');
    expect(google.assertConfigured).toHaveBeenCalled();
    expect(stateDeleteMany).toHaveBeenCalledTimes(1);
    expect(stateCreate).toHaveBeenCalledTimes(1);

    const created = stateCreate.mock.calls[0]?.[0]?.data;
    const state = google.buildAuthorizationUrl.mock.calls[0]?.[0];

    expect(created).toMatchObject({ provider: 'GOOGLE', state });
    expect(start.state).toBe(state);
    expect(created.expiresAt.getTime()).toBeGreaterThan(Date.now());

    // PKCE: a verifier is stored and only its S256 challenge is sent.
    expect(typeof created.codeVerifier).toBe('string');
    expect(created.codeVerifier.length).toBeGreaterThanOrEqual(43);
    const challenge = google.buildAuthorizationUrl.mock.calls[0]?.[1];
    const { createHash } = await import('node:crypto');
    expect(challenge).toBe(
      createHash('sha256').update(created.codeVerifier).digest('base64url'),
    );
  });

  it('rejects a callback whose state cookie does not match (login CSRF)', async () => {
    storedState();

    await expect(
      service.handleCallback('GOOGLE', 'code', 'state', 'other-state'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      service.handleCallback('GOOGLE', 'code', 'state', undefined),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(google.exchangeCode).not.toHaveBeenCalled();
  });

  it('passes the stored PKCE verifier to the code exchange', async () => {
    storedState();
    google.exchangeCode.mockResolvedValue(profile);
    accountFindUnique.mockResolvedValue({
      user,
      photoUrl: profile.photoUrl,
    });

    await service.handleCallback('GOOGLE', 'code', 'state', 'state');

    expect(google.exchangeCode).toHaveBeenCalledWith('code', 'verifier-123');
  });

  it('rejects a state that belongs to another provider', async () => {
    storedState('GITHUB');

    await expect(
      service.handleCallback('GOOGLE', 'code', 'state', 'state'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(google.exchangeCode).not.toHaveBeenCalled();
  });

  it('rejects an expired state', async () => {
    stateFindUnique.mockResolvedValue({
      id: 1,
      provider: 'GOOGLE',
      expiresAt: new Date(Date.now() - 1),
    });

    await expect(
      service.handleCallback('GOOGLE', 'code', 'state', 'state'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(google.exchangeCode).not.toHaveBeenCalled();
  });

  it('reuses the user for an existing OAuth account', async () => {
    storedState();
    google.exchangeCode.mockResolvedValue(profile);
    accountFindUnique.mockResolvedValue({
      user,
      photoUrl: profile.photoUrl,
    });

    const result = await service.handleCallback(
      'GOOGLE',
      'code',
      'state',
      'state',
    );

    expect(stateDelete).toHaveBeenCalledWith({ where: { id: 1 } });
    expect(result).toBe(session);
    expect(createSessionForUser).toHaveBeenCalledWith(user);
    expect(userCreate).not.toHaveBeenCalled();
    expect(accountCreate).not.toHaveBeenCalled();
  });

  it('refreshes the stored provider photo on login', async () => {
    storedState();
    google.exchangeCode.mockResolvedValue(profile);
    accountFindUnique.mockResolvedValue({
      user,
      photoUrl: 'https://old.example/photo.jpg',
    });
    accountUpdate.mockResolvedValue({});

    await service.handleCallback('GOOGLE', 'code', 'state', 'state');

    expect(accountUpdate).toHaveBeenCalledWith({
      where: {
        provider_providerAccountId: {
          provider: 'GOOGLE',
          providerAccountId: 'provider-1',
        },
      },
      data: { photoUrl: profile.photoUrl },
    });
  });

  it('links the OAuth account to an existing email user', async () => {
    storedState();
    google.exchangeCode.mockResolvedValue(profile);
    accountFindUnique.mockResolvedValue(null);
    userFindUnique.mockResolvedValue(user);
    accountCreate.mockResolvedValue({});

    const result = await service.handleCallback(
      'GOOGLE',
      'code',
      'state',
      'state',
    );

    expect(accountCreate).toHaveBeenCalledWith({
      data: {
        provider: 'GOOGLE',
        providerAccountId: 'provider-1',
        userId: user.id,
        photoUrl: profile.photoUrl,
      },
    });
    expect(userCreate).not.toHaveBeenCalled();
    expect(result).toBe(session);
  });

  it('creates a passwordless user for a new verified email', async () => {
    storedState();
    google.exchangeCode.mockResolvedValue(profile);
    accountFindUnique.mockResolvedValue(null);
    userFindUnique.mockResolvedValue(null);
    userCreate.mockResolvedValue(user);

    const result = await service.handleCallback(
      'GOOGLE',
      'code',
      'state',
      'state',
    );

    expect(userCreate).toHaveBeenCalledWith({
      data: {
        email: 'reader@example.com',
        passwordHash: null,
        name: 'Reader',
        emailVerifiedAt: expect.any(Date),
        avatarSource: 'starter',
        avatarStarter: expect.any(String),
        oauthAccounts: {
          create: {
            provider: 'GOOGLE',
            providerAccountId: 'provider-1',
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
    expect(result).toBe(session);
  });

  it('rejects a profile without a verified email', async () => {
    storedState();
    google.exchangeCode.mockResolvedValue({
      ...profile,
      emailVerified: false,
    });

    await expect(
      service.handleCallback('GOOGLE', 'code', 'state', 'state'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(userCreate).not.toHaveBeenCalled();
  });

  it('returns 503 when the provider is not configured', async () => {
    google.assertConfigured.mockImplementation(() => {
      throw new ServiceUnavailableException('Google login is not configured');
    });

    await expect(service.getAuthorizationUrl('GOOGLE')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
