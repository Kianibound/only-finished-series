export const ACCESS_TOKEN_COOKIE = 'fs_access_token';
export const REFRESH_TOKEN_COOKIE = 'fs_refresh_token';
export const OAUTH_STATE_COOKIE = 'fs_oauth_state';

/** Pinned JWT issuer/audience/algorithm (see app.module.ts). */
export const JWT_ISSUER = 'only-finished-series';
export const JWT_AUDIENCE = 'only-finished-series-web';
export const JWT_ALGORITHM = 'HS256' as const;
