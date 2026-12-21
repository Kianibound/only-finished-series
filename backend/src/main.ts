import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { resolveCorsOrigins } from './common/cors-origins';
import { LoggingInterceptor } from './common/logging.interceptor';
import { createOriginCheckMiddleware } from './common/origin-check.middleware';
import { initSentry, setupSentryErrorHandler } from './common/sentry';
import { assertTurnstileConfiguredForProduction } from './common/turnstile.service';

/**
 * How many reverse-proxy hops sit in front of this process. Locally
 * there are none, so the default is 0 (trust nothing, request.ip is
 * the real client). At deploy time set TRUST_PROXY_HOPS to the exact
 * number of proxies/CDN layers so rate limiting sees real client IPs
 * instead of one shared proxy IP. Never set this higher than the real
 * hop count: clients could then spoof X-Forwarded-For.
 */
function resolveTrustProxyHops(): number {
  const hops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
  return Number.isInteger(hops) && hops > 0 ? hops : 0;
}

async function bootstrap() {
  assertTurnstileConfiguredForProduction();
  const sentryEnabled = initSentry();
  const app = await NestFactory.create(AppModule);

  const trustProxyHops = resolveTrustProxyHops();
  if (trustProxyHops > 0) {
    app.getHttpAdapter().getInstance().set('trust proxy', trustProxyHops);
  }

  const allowedOrigins = resolveCorsOrigins();

  app.use(helmet());
  app.use(cookieParser());
  app.use(createOriginCheckMiddleware(allowedOrigins));
  app.useGlobalInterceptors(new LoggingInterceptor());

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);

  if (sentryEnabled) {
    setupSentryErrorHandler(app);
  }
}

void bootstrap();
