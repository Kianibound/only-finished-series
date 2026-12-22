import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { PrismaService } from '../database/prisma.service';
import { UsersService } from '../users/users.service';
import type { UserProfile } from '../users/users.types';
import { TurnstileService } from '../common/turnstile.service';
import type { AuthTokenPurpose, User } from '../generated/prisma/client';
import { MailService } from '../mail/mail.service';
import type { AccessTokenPayload, AuthSession } from './auth.types';
import type { AdminLoginDto } from './dto/admin-login.dto';
import type { ChangePasswordDto } from './dto/change-password.dto';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';

const DEFAULT_ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const DEFAULT_REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const ADMIN_REMEMBER_REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const ADMIN_SHORT_REFRESH_TOKEN_TTL_SECONDS = 24 * 60 * 60;
const GENERIC_LOGIN_ERROR = 'Invalid email or password';
const GENERIC_REGISTER_ERROR =
  'Registration could not be completed. If you already have an account, please sign in.';
const EMAIL_NOT_VERIFIED_ERROR = {
  statusCode: 401,
  code: 'EMAIL_NOT_VERIFIED',
  message:
    'Please verify your email address first. Check your inbox for the verification link.',
};
const INVALID_TOKEN_ERROR = {
  statusCode: 400,
  code: 'INVALID_OR_EXPIRED_TOKEN',
  message: 'This link is invalid or has expired. Please request a new one.',
};
const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
/** Per-email cap for verification/reset mail, on top of the IP throttle. */
const EMAIL_ACTION_LIMIT = 3;
const EMAIL_ACTION_WINDOW_MS = 60 * 60 * 1000;

/**
 * A real argon2 hash of a throwaway password. Login verifies against
 * this when the email is unknown (or has no password), so response
 * timing does not reveal whether an account exists.
 */
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$5j0ungqvJYu7IbiTprFDKQ$tCH4pZE4AKxEWTnguwWI5pVMrsN4PtGWRmQXJhYeG44';

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /**
   * Timestamps of verification/reset mail actually sent, keyed by
   * purpose + email. In-memory is enough for the single-instance
   * deployment; the per-IP throttler is the other layer.
   */
  private readonly emailActionLog = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly turnstile: TurnstileService,
    private readonly mailService: MailService,
  ) {}

  async register(
    dto: RegisterDto,
  ): Promise<{ emailVerificationRequired: true }> {
    const email = this.normalizeEmail(dto.email);

    // Hash first, always: an existing email must take the same time
    // and get the same generic error as any other failed attempt, so
    // register cannot be used to enumerate accounts.
    const passwordHash = await this.hashPassword(dto.password);
    const existing = await this.usersService.findForAuth(email);

    if (existing) {
      throw new ConflictException(GENERIC_REGISTER_ERROR);
    }

    try {
      const user = await this.usersService.create({
        email,
        passwordHash,
        name: dto.name.trim(),
      });

      // No session yet: the account activates only after the emailed
      // verification link is used. A duplicate email above keeps the
      // same generic error and sends no mail, so register still
      // cannot enumerate accounts.
      await this.issueAndSendEmailToken(user, 'EMAIL_VERIFY');

      return { emailVerificationRequired: true };
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException(GENERIC_REGISTER_ERROR);
      }

      throw error;
    }
  }

  async login(dto: LoginDto): Promise<AuthSession> {
    const user = await this.usersService.findForAuth(
      this.normalizeEmail(dto.email),
    );

    const passwordMatches = await this.verifyPassword(
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
      dto.password,
    );

    if (!user || user.passwordHash === null || !passwordMatches) {
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }

    if (user.emailVerifiedAt === null) {
      throw new UnauthorizedException(EMAIL_NOT_VERIFIED_ERROR);
    }

    return this.createSession({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt,
    });
  }

  async createSessionForUser(user: UserProfile): Promise<AuthSession> {
    return this.createSession(user);
  }

  async adminLogin(dto: AdminLoginDto): Promise<AuthSession> {
    await this.turnstile.assertValid(dto.turnstileToken);

    const email = this.normalizeEmail(dto.email);
    const allowlist = (this.configService.get<string>('ADMIN_EMAILS') ?? '')
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean);

    if (allowlist.length > 0 && !allowlist.includes(email)) {
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }

    const user = await this.usersService.findForAuth(email);
    const passwordMatches = await this.verifyPassword(
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
      dto.password,
    );

    if (
      !user ||
      user.passwordHash === null ||
      user.role !== 'ADMIN' ||
      !passwordMatches
    ) {
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }

    if (user.emailVerifiedAt === null) {
      throw new UnauthorizedException(EMAIL_NOT_VERIFIED_ERROR);
    }

    const refreshTokenTtlSeconds = dto.rememberMe
      ? ADMIN_REMEMBER_REFRESH_TOKEN_TTL_SECONDS
      : ADMIN_SHORT_REFRESH_TOKEN_TTL_SECONDS;

    return this.createSession(
      {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        createdAt: user.createdAt,
      },
      refreshTokenTtlSeconds,
    );
  }

  async verifyEmail(token: string): Promise<{ success: true }> {
    const user = await this.consumeEmailToken(token, 'EMAIL_VERIFY');

    if (user.emailVerifiedAt === null) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { emailVerifiedAt: new Date() },
      });
    }

    return { success: true };
  }

  /**
   * Always resolves with the same generic result, whether or not the
   * email has an (unverified) account, so it cannot enumerate users.
   */
  async resendVerification(email: string): Promise<{ success: true }> {
    const user = await this.usersService.findForAuth(
      this.normalizeEmail(email),
    );

    if (
      user &&
      user.passwordHash !== null &&
      user.emailVerifiedAt === null &&
      this.allowEmailAction('EMAIL_VERIFY', user.email)
    ) {
      await this.issueAndSendEmailToken(user, 'EMAIL_VERIFY');
    }

    return { success: true };
  }

  /** Generic response like resendVerification; see above. */
  async forgotPassword(email: string): Promise<{ success: true }> {
    const user = await this.usersService.findForAuth(
      this.normalizeEmail(email),
    );

    // OAuth-only accounts have no password to reset and get no mail;
    // the response is identical either way.
    if (
      user &&
      user.passwordHash !== null &&
      this.allowEmailAction('PASSWORD_RESET', user.email)
    ) {
      await this.issueAndSendEmailToken(user, 'PASSWORD_RESET');
    }

    return { success: true };
  }

  async resetPassword(
    token: string,
    newPassword: string,
  ): Promise<{ success: true }> {
    const user = await this.consumeEmailToken(token, 'PASSWORD_RESET');
    const passwordHash = await this.hashPassword(newPassword);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          // Using the emailed link proves inbox ownership.
          emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
        },
      }),
      // Every existing session dies with the old password.
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    return { success: true };
  }

  async changePassword(
    userId: number,
    dto: ChangePasswordDto,
  ): Promise<AuthSession> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }

    if (user.passwordHash === null) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'NO_PASSWORD_SET',
        message:
          'This account signs in with Google or GitHub and has no password to change.',
      });
    }

    const currentMatches = await this.verifyPassword(
      user.passwordHash,
      dto.currentPassword,
    );

    if (!currentMatches) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'CURRENT_PASSWORD_INCORRECT',
        message: 'Your current password is incorrect.',
      });
    }

    const passwordHash = await this.hashPassword(dto.newPassword);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    // Fresh session for this browser; every other session was revoked.
    return this.createSession({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt,
    });
  }

  /**
   * Creates a single-use emailed token. Only its SHA-256 hash is
   * stored; the raw token exists only in the email link. Issuing a
   * new token invalidates every previous unused one for the purpose.
   * Mail failure is logged (without the token) and swallowed: the
   * caller response stays generic and the user can request a resend.
   */
  private async issueAndSendEmailToken(
    user: { id: number; email: string },
    purpose: AuthTokenPurpose,
  ): Promise<void> {
    const rawToken = randomBytes(32).toString('base64url');
    const ttlMs =
      purpose === 'EMAIL_VERIFY' ? VERIFY_TOKEN_TTL_MS : RESET_TOKEN_TTL_MS;
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.authToken.updateMany({
        where: { userId: user.id, purpose, usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.authToken.create({
        data: {
          tokenHash: this.hashToken(rawToken),
          purpose,
          userId: user.id,
          expiresAt: new Date(now.getTime() + ttlMs),
        },
      }),
    ]);

    const isVerify = purpose === 'EMAIL_VERIFY';
    const link = `${this.frontendBaseUrl()}/${
      isVerify ? 'verify-email' : 'reset-password'
    }?token=${encodeURIComponent(rawToken)}`;

    try {
      await this.mailService.sendMail({
        to: user.email,
        subject: isVerify
          ? 'Verify your email — Only Finished Series'
          : 'Reset your password — Only Finished Series',
        text: [
          'Hi,',
          '',
          isVerify
            ? 'Please confirm this email address for your Only Finished Series account:'
            : 'We received a request to reset the password for your Only Finished Series account:',
          '',
          link,
          '',
          isVerify
            ? 'This link works once and expires in 24 hours.'
            : 'This link works once and expires in 1 hour.',
          'If you did not request this, you can ignore this email.',
        ].join('\n'),
      });
    } catch (error) {
      this.logger.error(
        `${purpose} email failed for user ${user.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /**
   * Validates and atomically consumes an emailed token. The
   * conditional update makes reuse (or a concurrent second use)
   * fail even if both requests read the row first.
   */
  private async consumeEmailToken(
    rawToken: string,
    purpose: AuthTokenPurpose,
  ): Promise<User> {
    const stored = await this.prisma.authToken.findUnique({
      where: { tokenHash: this.hashToken(rawToken) },
      include: { user: true },
    });

    if (
      !stored ||
      stored.purpose !== purpose ||
      stored.usedAt !== null ||
      stored.expiresAt.getTime() <= Date.now()
    ) {
      throw new BadRequestException(INVALID_TOKEN_ERROR);
    }

    const consumed = await this.prisma.authToken.updateMany({
      where: { id: stored.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    if (consumed.count === 0) {
      throw new BadRequestException(INVALID_TOKEN_ERROR);
    }

    return stored.user;
  }

  private allowEmailAction(purpose: AuthTokenPurpose, email: string): boolean {
    const key = `${purpose}:${email}`;
    const cutoff = Date.now() - EMAIL_ACTION_WINDOW_MS;
    const recent = (this.emailActionLog.get(key) ?? []).filter(
      (sentAt) => sentAt > cutoff,
    );

    if (recent.length >= EMAIL_ACTION_LIMIT) {
      this.emailActionLog.set(key, recent);
      return false;
    }

    recent.push(Date.now());
    this.emailActionLog.set(key, recent);
    return true;
  }

  private frontendBaseUrl(): string {
    return (
      this.configService.get<string>('FRONTEND_URL')?.trim() ||
      'http://localhost:3001'
    ).replace(/\/+$/, '');
  }

  async refresh(refreshToken: string): Promise<AuthSession> {
    const tokenHash = this.hashToken(refreshToken);
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!storedToken) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (storedToken.revokedAt !== null) {
      // Reuse of an already-rotated/revoked token is a strong signal
      // the token was stolen: revoke every session of this user.
      await this.revokeAllRefreshTokens(storedToken.userId);
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (storedToken.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    // Conditional revoke: if a concurrent request rotated this token
    // first, this update matches nothing and we treat it as reuse.
    const rotated = await this.prisma.refreshToken.updateMany({
      where: { id: storedToken.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    if (rotated.count === 0) {
      await this.revokeAllRefreshTokens(storedToken.userId);
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    return this.createSession({
      id: storedToken.user.id,
      email: storedToken.user.email,
      name: storedToken.user.name,
      role: storedToken.user.role,
      createdAt: storedToken.user.createdAt,
    });
  }

  private async revokeAllRefreshTokens(userId: number): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async logout(refreshToken?: string): Promise<void> {
    if (!refreshToken) {
      return;
    }

    await this.prisma.refreshToken.updateMany({
      where: {
        tokenHash: this.hashToken(refreshToken),
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  async issueAccessToken(user: UserProfile): Promise<string> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
    };

    return this.jwtService.signAsync(payload);
  }

  async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
    try {
      return await this.jwtService.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }

  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password);
  }

  async verifyPassword(
    passwordHash: string,
    password: string,
  ): Promise<boolean> {
    try {
      return await argon2.verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  private async createSession(
    user: UserProfile,
    refreshTokenTtlSeconds = this.getRefreshTokenTtlSeconds(),
  ): Promise<AuthSession> {
    const accessTokenTtlSeconds = this.getAccessTokenTtlSeconds();
    const accessToken = await this.issueAccessToken(user);
    const refreshToken = randomBytes(48).toString('base64url');

    await this.prisma.refreshToken.create({
      data: {
        tokenHash: this.hashToken(refreshToken),
        userId: user.id,
        expiresAt: new Date(Date.now() + refreshTokenTtlSeconds * 1000),
      },
    });

    return {
      user,
      accessToken,
      refreshToken,
      accessTokenTtlSeconds,
      refreshTokenTtlSeconds,
    };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private getAccessTokenTtlSeconds(): number {
    return this.readPositiveNumber(
      'ACCESS_TOKEN_TTL',
      DEFAULT_ACCESS_TOKEN_TTL_SECONDS,
    );
  }

  private getRefreshTokenTtlSeconds(): number {
    return this.readPositiveNumber(
      'REFRESH_TOKEN_TTL',
      DEFAULT_REFRESH_TOKEN_TTL_SECONDS,
    );
  }

  private readPositiveNumber(key: string, fallback: number): number {
    const value = Number(this.configService.get<string>(key) ?? fallback);
    return Number.isFinite(value) && value > 0 ? value : fallback;
  }
}
