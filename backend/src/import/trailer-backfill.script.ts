import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import { TrailerBackfillService } from './trailer-backfill.service';

async function main(): Promise<void> {
  const logger = new Logger('TrailerBackfillScript');
  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const service = app.get(TrailerBackfillService);
    const summary = await service.backfill();
    logger.log(`Trailer backfill finished: ${JSON.stringify(summary)}`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('TrailerBackfillScript');
  logger.error(
    error instanceof Error ? error.message : 'Trailer backfill failed',
  );
  process.exitCode = 1;
});
