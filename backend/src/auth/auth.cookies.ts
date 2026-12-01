import type { CookieOptions, Response } from 'express';
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from './auth.constants';
import type { AuthSession } from './auth.types';

interface SetAuthCookieOptions {
  persistentRefreshCookie?: boolean;
}

function baseCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  };
}

export function setAuthCookies(
  response: Response,
  session: AuthSession,
  options: SetAuthCookieOptions = {},
): void {
  response.cookie(ACCESS_TOKEN_COOKIE, session.accessToken, {
    ...baseCookieOptions(),
    maxAge: session.accessTokenTtlSeconds * 1000,
  });
  response.cookie(
    REFRESH_TOKEN_COOKIE,
    session.refreshToken,
    options.persistentRefreshCookie === false
      ? baseCookieOptions()
      : {
          ...baseCookieOptions(),
          maxAge: session.refreshTokenTtlSeconds * 1000,
        },
  );
}

export function clearAuthCookies(response: Response): void {
  response.clearCookie(ACCESS_TOKEN_COOKIE, baseCookieOptions());
  response.clearCookie(REFRESH_TOKEN_COOKIE, baseCookieOptions());
}
