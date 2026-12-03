import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import { CountryBackfillService } from './country-backfill.service';

async function main(): Promise<void> {
  const logger = new Logger('CountryBackfillScript');
  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const service = app.get(CountryBackfillService);
    const summary = await service.backfill();
    logger.log(`Country backfill finished: ${JSON.stringify(summary)}`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('CountryBackfillScript');
  logger.error(
    error instanceof Error ? error.message : 'Country backfill failed',
  );
  process.exitCode = 1;
});
