import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import { LanguageBackfillService } from './language-backfill.service';

async function main(): Promise<void> {
  const logger = new Logger('LanguageBackfillScript');
  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const service = app.get(LanguageBackfillService);
    const summary = await service.backfill();
    logger.log(`Language backfill finished: ${JSON.stringify(summary)}`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('LanguageBackfillScript');
  logger.error(
    error instanceof Error ? error.message : 'Language backfill failed',
  );
  process.exitCode = 1;
});
