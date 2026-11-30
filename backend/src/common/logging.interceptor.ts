import {
  HttpException,
  Injectable,
  Logger,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { tap, type Observable } from 'rxjs';
import { captureSentryException } from './sentry';

interface RequestLogEntry {
  level: 'info' | 'error';
  requestId: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  message?: string;
  stack?: string;
}

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(LoggingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const requestId = randomUUID();
    const startedAt = Date.now();
    const method = request.method;
    const path = request.originalUrl ?? request.url;

    const write = (
      status: number,
      extra?: { message?: string; stack?: string },
    ): void => {
      const entry: RequestLogEntry = {
        level: status >= 500 ? 'error' : 'info',
        requestId,
        method,
        path,
        status,
        durationMs: Date.now() - startedAt,
        ...extra,
      };

      process.stdout.write(`${JSON.stringify(entry)}\n`);
    };

    return next.handle().pipe(
      tap({
        next: () => write(response.statusCode),
        error: (error: unknown) => {
          const status =
            error instanceof HttpException ? error.getStatus() : 500;
          const message =
            error instanceof Error ? error.message : String(error);
          const stack = error instanceof Error ? error.stack : undefined;

          write(status, { message, stack });
          this.logger.error(
            `${method} ${path} failed with ${status}: ${message}`,
          );

          if (status >= 500) {
            captureSentryException(error);
          }
        },
      }),
    );
  }
}
