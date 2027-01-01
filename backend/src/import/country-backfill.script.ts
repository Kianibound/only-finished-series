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
    const limitArg = process.argv.find((arg) => arg.startsWith('--limit='));
    const limit = limitArg
      ? Number(limitArg.slice('--limit='.length))
      : undefined;
    const afterArg = process.argv.find((arg) => arg.startsWith('--after='));
    const afterId = afterArg
      ? Number(afterArg.slice('--after='.length))
      : undefined;
    const summary = await service.backfill(limit, afterId);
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
