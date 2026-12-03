import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import { RuntimeBackfillService } from './runtime-backfill.service';

async function main(): Promise<void> {
  const logger = new Logger('RuntimeBackfillScript');
  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const service = app.get(RuntimeBackfillService);
    const summary = await service.backfill();
    logger.log(`Runtime backfill finished: ${JSON.stringify(summary)}`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('RuntimeBackfillScript');
  logger.error(
    error instanceof Error ? error.message : 'Runtime backfill failed',
  );
  process.exitCode = 1;
});
