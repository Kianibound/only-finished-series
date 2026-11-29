import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import { CreditsBackfillService } from './credits-backfill.service';

async function main(): Promise<void> {
  const logger = new Logger('CreditsBackfillScript');
  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const service = app.get(CreditsBackfillService);
    const summary = await service.backfill();
    logger.log(`Credits backfill finished: ${JSON.stringify(summary)}`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('CreditsBackfillScript');
  logger.error(
    error instanceof Error ? error.message : 'Credits backfill failed',
  );
  process.exitCode = 1;
});
