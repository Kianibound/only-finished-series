import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../generated/prisma/client';
import type { PrismaService } from '../database/prisma.service';
import type { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import type { TurnstileService } from '../common/turnstile.service';

describe('AuthService', () => {
  const findForAuth = vi.fn();
  const createUser = vi.fn();
  const refreshTokenCreate = vi.fn();
  const refreshTokenFindUnique = vi.fn();
  const refreshTokenUpdate = vi.fn();
  const refreshTokenUpdateMany = vi.fn();
  const turnstileAssertValid = vi.fn();

  const usersService = {
    findForAuth,
    create: createUser,
  } as unknown as UsersService;

  const prisma = {
    refreshToken: {
      create: refreshTokenCreate,
      findUnique: refreshTokenFindUnique,
      update: refreshTokenUpdate,
      updateMany: refreshTokenUpdateMany,
    },
  } as unknown as PrismaService;

  const configService = new ConfigService({
    ACCESS_TOKEN_TTL: 900,
    REFRESH_TOKEN_TTL: 604800,
  });

  const jwtService = new JwtService({
    secret: 'test-secret',
    signOptions: { expiresIn: 900 },
  });

  const user: User = {
    id: 1,
    email: 'reader@example.com',
    passwordHash: 'hash',
    name: 'Reader',
    role: 'USER',
    avatarSource: 'starter',
    avatarStarter: 'dark-raincoat.webp',
    avatarUploadMime: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const service = new AuthService(
    prisma,
    usersService,
    jwtService,
    configService,
    { assertValid: turnstileAssertValid } as unknown as TurnstileService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    turnstileAssertValid.mockResolvedValue(undefined);
  });

  it('hashes a password and verifies it', async () => {
    const passwordHash = await service.hashPassword('correct horse battery');

    expect(passwordHash).not.toBe('correct horse battery');
    await expect(
      service.verifyPassword(passwordHash, 'correct horse battery'),
    ).resolves.toBe(true);
    await expect(service.verifyPassword(passwordHash, 'wrong')).resolves.toBe(
      false,
    );
  });

  it('issues and verifies an access token', async () => {
    const token = await service.issueAccessToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt,
    });

    const payload = await service.verifyAccessToken(token);

    expect(payload.sub).toBe(user.id);
    expect(payload.email).toBe(user.email);
  });

  it('rejects an invalid access token', async () => {
    await expect(
      service.verifyAccessToken('not-a-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a duplicate email on register with a generic error', async () => {
    findForAuth.mockResolvedValue(user);

    await expect(
      service.register({
        email: user.email,
        password: 'password123',
        name: 'Reader',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('does not confirm the email exists in the register error', async () => {
    findForAuth.mockResolvedValue(user);

    await expect(
      service.register({
        email: user.email,
        password: 'long-enough-password',
        name: 'Reader',
      }),
    ).rejects.toMatchObject({
      message: expect.not.stringContaining('already registered'),
    });
  });

  it('rejects login for an unknown email with the generic error', async () => {
    findForAuth.mockResolvedValue(null);

    await expect(
      service.login({
        email: 'nobody@example.com',
        password: 'long-enough-password',
      }),
    ).rejects.toMatchObject({ message: 'Invalid email or password' });
  });

  it('rejects a wrong password on login', async () => {
    findForAuth.mockResolvedValue({
      ...user,
      passwordHash: await service.hashPassword('correct-password'),
    });

    await expect(
      service.login({
        email: user.email,
        password: 'wrong-password',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects email login for an OAuth-only user with no password', async () => {
    findForAuth.mockResolvedValue({
      ...user,
      passwordHash: null,
    });

    await expect(
      service.login({
        email: user.email,
        password: 'anything',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects an invalid refresh token', async () => {
    refreshTokenFindUnique.mockResolvedValue(null);

    await expect(service.refresh('invalid-token')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('revokes every session when a revoked refresh token is reused', async () => {
    refreshTokenFindUnique.mockResolvedValue({
      id: 5,
      userId: user.id,
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
      user,
    });
    refreshTokenUpdateMany.mockResolvedValue({ count: 3 });

    await expect(service.refresh('stolen-token')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(refreshTokenUpdateMany).toHaveBeenCalledWith({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(refreshTokenCreate).not.toHaveBeenCalled();
  });

  it('rotates a valid refresh token exactly once', async () => {
    refreshTokenFindUnique.mockResolvedValue({
      id: 5,
      userId: user.id,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user,
    });
    refreshTokenUpdateMany.mockResolvedValue({ count: 1 });
    refreshTokenCreate.mockResolvedValue({});

    const session = await service.refresh('valid-token');

    expect(session.refreshToken).toBeTruthy();
    expect(refreshTokenUpdateMany).toHaveBeenCalledWith({
      where: { id: 5, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('creates a refresh token on successful login', async () => {
    findForAuth.mockResolvedValue({
      ...user,
      passwordHash: await service.hashPassword('correct-password'),
    });
    refreshTokenCreate.mockResolvedValue({});

    const session = await service.login({
      email: user.email,
      password: 'correct-password',
    });

    expect(session.accessToken).toBeTruthy();
    expect(session.refreshToken).toBeTruthy();
    expect(refreshTokenCreate).toHaveBeenCalledTimes(1);
  });

  it('admin login uses a 7-day session when remember me is checked', async () => {
    findForAuth.mockResolvedValue({
      ...user,
      role: 'ADMIN',
      passwordHash: await service.hashPassword('correct-password'),
    });
    refreshTokenCreate.mockResolvedValue({});

    const session = await service.adminLogin({
      email: user.email,
      password: 'correct-password',
      rememberMe: true,
    });

    expect(turnstileAssertValid).toHaveBeenCalledWith(undefined);
    expect(session.refreshTokenTtlSeconds).toBe(7 * 24 * 60 * 60);
  });

  it('admin login uses a one-day session without remember me', async () => {
    findForAuth.mockResolvedValue({
      ...user,
      role: 'ADMIN',
      passwordHash: await service.hashPassword('correct-password'),
    });
    refreshTokenCreate.mockResolvedValue({});

    const session = await service.adminLogin({
      email: user.email,
      password: 'correct-password',
      rememberMe: false,
    });

    expect(session.refreshTokenTtlSeconds).toBe(24 * 60 * 60);
  });

  it('admin login rejects non-admin accounts with a generic error', async () => {
    findForAuth.mockResolvedValue({
      ...user,
      role: 'USER',
      passwordHash: await service.hashPassword('correct-password'),
    });

    await expect(
      service.adminLogin({
        email: user.email,
        password: 'correct-password',
      }),
    ).rejects.toMatchObject({
      message: 'Invalid email or password',
    });
  });

  it('admin login rejects a wrong password with the same generic error', async () => {
    findForAuth.mockResolvedValue({
      ...user,
      role: 'ADMIN',
      passwordHash: await service.hashPassword('correct-password'),
    });

    await expect(
      service.adminLogin({
        email: user.email,
        password: 'wrong-password',
      }),
    ).rejects.toMatchObject({
      message: 'Invalid email or password',
    });
  });
});
