import type { NextFunction, Request, Response } from 'express';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from '../auth/auth.constants';

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function originOf(value: string | undefined): string | null {
  if (!value) {
    return null;
  }

  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function hasAuthCookie(request: Request): boolean {
  const cookieHeader = request.headers.cookie ?? '';
  return (
    cookieHeader.includes(`${ACCESS_TOKEN_COOKIE}=`) ||
    cookieHeader.includes(`${REFRESH_TOKEN_COOKIE}=`)
  );
}

/**
 * CSRF defense in depth on top of SameSite=Lax cookies: a mutation
 * that carries our auth cookies must come from an allowlisted browser
 * origin. Browsers always send Origin on cross-origin mutations and
 * on same-origin POSTs, so a cookie-bearing mutation with no Origin
 * and no Referer is not a normal browser request.
 *
 * Requests without auth cookies (public endpoints, non-browser
 * clients) keep working exactly as before; a present-but-foreign
 * Origin is rejected for every mutation.
 */
export function createOriginCheckMiddleware(allowedOrigins: string[]) {
  const allowed = new Set(allowedOrigins);

  return (request: Request, response: Response, next: NextFunction): void => {
    if (!MUTATION_METHODS.has(request.method)) {
      next();
      return;
    }

    const origin = originOf(request.headers.origin);
    const refererOrigin = originOf(request.headers.referer);
    const claimedOrigin = origin ?? refererOrigin;

    if (claimedOrigin !== null) {
      if (allowed.has(claimedOrigin)) {
        next();
        return;
      }

      response.status(403).json({ message: 'Forbidden origin' });
      return;
    }

    if (hasAuthCookie(request)) {
      response.status(403).json({ message: 'Forbidden origin' });
      return;
    }

    next();
  };
}
