import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { LoggingInterceptor } from './common/logging.interceptor';
import { initSentry, setupSentryErrorHandler } from './common/sentry';

function resolveCorsOrigins(): string[] {
  const allowedOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (allowedOrigins.length > 0) {
    return allowedOrigins;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('CORS_ORIGINS must be set in production');
  }

  return ['http://localhost:3001'];
}

async function bootstrap() {
  const sentryEnabled = initSentry();
  const app = await NestFactory.create(AppModule);

  app.use(helmet());
  app.use(cookieParser());
  app.useGlobalInterceptors(new LoggingInterceptor());

  app.enableCors({
    origin: resolveCorsOrigins(),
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
