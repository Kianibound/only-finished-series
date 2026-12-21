/**
 * Single source of truth for the browser origins allowed to talk to
 * this API. Used by CORS (main.ts) and by the Origin check that
 * protects cookie-authenticated mutations from CSRF.
 */
export function resolveCorsOrigins(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const allowedOrigins = (env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (allowedOrigins.length > 0) {
    return allowedOrigins;
  }

  if (env.NODE_ENV === 'production') {
    throw new Error('CORS_ORIGINS must be set in production');
  }

  return ['http://localhost:3001'];
}
