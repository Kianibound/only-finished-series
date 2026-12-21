import { createHash, randomBytes } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { PrismaService } from '../database/prisma.service';
import { UsersService } from '../users/users.service';
import type { UserProfile } from '../users/users.types';
import { TurnstileService } from '../common/turnstile.service';
import type { AccessTokenPayload, AuthSession } from './auth.types';
import type { AdminLoginDto } from './dto/admin-login.dto';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';

const DEFAULT_ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const DEFAULT_REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const ADMIN_REMEMBER_REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const ADMIN_SHORT_REFRESH_TOKEN_TTL_SECONDS = 24 * 60 * 60;
const GENERIC_LOGIN_ERROR = 'Invalid email or password';
const GENERIC_REGISTER_ERROR =
  'Registration could not be completed. If you already have an account, please sign in.';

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
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly turnstile: TurnstileService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthSession> {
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

      return this.createSession(user);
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
