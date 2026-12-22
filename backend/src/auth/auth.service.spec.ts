import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../generated/prisma/client';
import type { PrismaService } from '../database/prisma.service';
import type { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import type { TurnstileService } from '../common/turnstile.service';
import type { MailService } from '../mail/mail.service';

describe('AuthService', () => {
  const findForAuth = vi.fn();
  const createUser = vi.fn();
  const refreshTokenCreate = vi.fn();
  const refreshTokenFindUnique = vi.fn();
  const refreshTokenUpdate = vi.fn();
  const refreshTokenUpdateMany = vi.fn();
  const turnstileAssertValid = vi.fn();
  const authTokenCreate = vi.fn();
  const authTokenFindUnique = vi.fn();
  const authTokenUpdateMany = vi.fn();
  const userFindUnique = vi.fn();
  const userUpdate = vi.fn();
  const sendMail = vi.fn();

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
    authToken: {
      create: authTokenCreate,
      findUnique: authTokenFindUnique,
      updateMany: authTokenUpdateMany,
    },
    user: {
      findUnique: userFindUnique,
      update: userUpdate,
    },
    $transaction: vi.fn(async (operations: unknown[]) =>
      Promise.all(operations as Promise<unknown>[]),
    ),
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
    emailVerifiedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const service = new AuthService(
    prisma,
    usersService,
    jwtService,
    configService,
    { assertValid: turnstileAssertValid } as unknown as TurnstileService,
    { sendMail } as unknown as MailService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    turnstileAssertValid.mockResolvedValue(undefined);
    authTokenCreate.mockResolvedValue({});
    authTokenUpdateMany.mockResolvedValue({ count: 1 });
    userUpdate.mockResolvedValue({});
    refreshTokenUpdateMany.mockResolvedValue({ count: 1 });
    sendMail.mockResolvedValue(undefined);
  });

  function storedToken(overrides: Record<string, unknown> = {}) {
    return {
      id: 9,
      tokenHash: 'stored-hash',
      purpose: 'EMAIL_VERIFY',
      userId: user.id,
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null,
      createdAt: new Date(),
      user,
      ...overrides,
    };
  }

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

  it('register creates an unverified account and emails a hashed token', async () => {
    findForAuth.mockResolvedValue(null);
    createUser.mockResolvedValue({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt,
    });

    const result = await service.register({
      email: user.email,
      password: 'correct-password',
      name: 'Reader',
    });

    expect(result).toEqual({ emailVerificationRequired: true });
    expect(refreshTokenCreate).not.toHaveBeenCalled();
    expect(sendMail).toHaveBeenCalledTimes(1);

    const mail = sendMail.mock.calls[0][0] as { to: string; text: string };
    expect(mail.to).toBe(user.email);
    const rawToken = mail.text.match(/token=([A-Za-z0-9_-]+)/)?.[1];
    expect(rawToken).toBeTruthy();
    expect(mail.text).toContain('/verify-email?token=');

    // Only the SHA-256 hash of the emailed token is stored.
    const created = authTokenCreate.mock.calls[0][0] as {
      data: { tokenHash: string; purpose: string };
    };
    expect(created.data.purpose).toBe('EMAIL_VERIFY');
    expect(created.data.tokenHash).toBe(
      createHash('sha256')
        .update(rawToken as string)
        .digest('hex'),
    );
    expect(created.data.tokenHash).not.toBe(rawToken);
  });

  it('blocks login until the email is verified', async () => {
    findForAuth.mockResolvedValue({
      ...user,
      emailVerifiedAt: null,
      passwordHash: await service.hashPassword('correct-password'),
    });

    await expect(
      service.login({ email: user.email, password: 'correct-password' }),
    ).rejects.toMatchObject({
      response: { code: 'EMAIL_NOT_VERIFIED' },
    });
    expect(refreshTokenCreate).not.toHaveBeenCalled();
  });

  it('verifyEmail marks the user verified and consumes the token once', async () => {
    authTokenFindUnique.mockResolvedValue(
      storedToken({ user: { ...user, emailVerifiedAt: null } }),
    );

    await expect(service.verifyEmail('raw-token')).resolves.toEqual({
      success: true,
    });
    expect(authTokenUpdateMany).toHaveBeenCalledWith({
      where: { id: 9, usedAt: null },
      data: { usedAt: expect.any(Date) },
    });
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: user.id },
      data: { emailVerifiedAt: expect.any(Date) },
    });
  });

  it('rejects an expired, used, or wrong-purpose token', async () => {
    authTokenFindUnique.mockResolvedValue(
      storedToken({ expiresAt: new Date(Date.now() - 1000) }),
    );
    await expect(service.verifyEmail('raw-token')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    authTokenFindUnique.mockResolvedValue(storedToken({ usedAt: new Date() }));
    await expect(service.verifyEmail('raw-token')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    authTokenFindUnique.mockResolvedValue(
      storedToken({ purpose: 'PASSWORD_RESET' }),
    );
    await expect(service.verifyEmail('raw-token')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(userUpdate).not.toHaveBeenCalled();
  });

  it('rejects token reuse when the atomic consume matches nothing', async () => {
    authTokenFindUnique.mockResolvedValue(storedToken());
    authTokenUpdateMany.mockResolvedValue({ count: 0 });

    await expect(service.verifyEmail('raw-token')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('resend invalidates previous tokens and stays generic for unknown email', async () => {
    findForAuth.mockResolvedValue({ ...user, emailVerifiedAt: null });

    await expect(service.resendVerification(user.email)).resolves.toEqual({
      success: true,
    });
    expect(authTokenUpdateMany).toHaveBeenCalledWith({
      where: { userId: user.id, purpose: 'EMAIL_VERIFY', usedAt: null },
      data: { usedAt: expect.any(Date) },
    });
    expect(sendMail).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    findForAuth.mockResolvedValue(null);
    await expect(
      service.resendVerification('nobody@example.com'),
    ).resolves.toEqual({ success: true });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('forgotPassword stays generic and sends nothing for unknown or OAuth-only accounts', async () => {
    findForAuth.mockResolvedValue(null);
    await expect(service.forgotPassword('nobody@example.com')).resolves.toEqual(
      { success: true },
    );

    findForAuth.mockResolvedValue({ ...user, passwordHash: null });
    await expect(service.forgotPassword(user.email)).resolves.toEqual({
      success: true,
    });
    expect(sendMail).not.toHaveBeenCalled();

    findForAuth.mockResolvedValue(user);
    await expect(service.forgotPassword(user.email)).resolves.toEqual({
      success: true,
    });
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = sendMail.mock.calls[0][0] as { text: string };
    expect(mail.text).toContain('/reset-password?token=');
  });

  it('resetPassword sets the new password, verifies email, revokes sessions', async () => {
    authTokenFindUnique.mockResolvedValue(
      storedToken({
        purpose: 'PASSWORD_RESET',
        user: { ...user, emailVerifiedAt: null },
      }),
    );

    await expect(
      service.resetPassword('raw-token', 'brand-new-password'),
    ).resolves.toEqual({ success: true });

    const update = userUpdate.mock.calls[0][0] as {
      data: { passwordHash: string; emailVerifiedAt: Date };
    };
    await expect(
      service.verifyPassword(update.data.passwordHash, 'brand-new-password'),
    ).resolves.toBe(true);
    expect(update.data.emailVerifiedAt).toBeInstanceOf(Date);
    expect(refreshTokenUpdateMany).toHaveBeenCalledWith({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('changePassword rejects a wrong current password', async () => {
    userFindUnique.mockResolvedValue({
      ...user,
      passwordHash: await service.hashPassword('correct-password'),
    });

    await expect(
      service.changePassword(user.id, {
        currentPassword: 'wrong-password',
        newPassword: 'brand-new-password',
      }),
    ).rejects.toMatchObject({
      response: { code: 'CURRENT_PASSWORD_INCORRECT' },
    });
    expect(userUpdate).not.toHaveBeenCalled();
  });

  it('changePassword handles OAuth-only accounts without a password', async () => {
    userFindUnique.mockResolvedValue({ ...user, passwordHash: null });

    await expect(
      service.changePassword(user.id, {
        currentPassword: 'whatever-password',
        newPassword: 'brand-new-password',
      }),
    ).rejects.toMatchObject({ response: { code: 'NO_PASSWORD_SET' } });
  });

  it('changePassword revokes other sessions and returns a fresh session', async () => {
    userFindUnique.mockResolvedValue({
      ...user,
      passwordHash: await service.hashPassword('correct-password'),
    });
    refreshTokenCreate.mockResolvedValue({});

    const session = await service.changePassword(user.id, {
      currentPassword: 'correct-password',
      newPassword: 'brand-new-password',
    });

    expect(session.accessToken).toBeTruthy();
    expect(refreshTokenUpdateMany).toHaveBeenCalledWith({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(refreshTokenCreate).toHaveBeenCalledTimes(1);
  });
});
