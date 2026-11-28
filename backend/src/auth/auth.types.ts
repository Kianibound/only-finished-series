import type { UserProfile } from '../users/users.types';

export interface AccessTokenPayload {
  sub: number;
  email: string;
}

export interface AuthSession {
  user: UserProfile;
  accessToken: string;
  refreshToken: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
}

export interface CookieRequest {
  cookies: Record<string, string | undefined>;
}

export interface AuthenticatedRequest extends CookieRequest {
  user: AccessTokenPayload;
}
