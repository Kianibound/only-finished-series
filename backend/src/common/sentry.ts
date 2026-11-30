import * as Sentry from '@sentry/node';
import type { INestApplication } from '@nestjs/common';

export function initSentry(): boolean {
  const dsn = process.env.SENTRY_DSN?.trim();

  if (!dsn) {
    return false;
  }

  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV ?? 'development',
    release: `finished-series-backend@${
      process.env.npm_package_version ?? '0.1.0'
    }`,
    tracesSampleRate: 0,
  });

  return true;
}

export function setupSentryErrorHandler(app: INestApplication): void {
  if (!process.env.SENTRY_DSN?.trim()) {
    return;
  }

  Sentry.setupExpressErrorHandler(app.getHttpAdapter().getInstance());
}

export function captureSentryException(error: unknown): void {
  if (!process.env.SENTRY_DSN?.trim()) {
    return;
  }

  Sentry.captureException(error);
}
