import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import { ImportService } from './import.service';

async function main(): Promise<void> {
  const resume = process.argv.slice(2).includes('--resume');
  const logger = new Logger('RatingImportScript');
  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const importService = app.get(ImportService);
    // --resume drains data/import-checkpoint.json (remaining ids from a
    // run that stopped on TMDB 403/429 or queued transient failures).
    const summary = resume
      ? await importService.resumeCheckpoint()
      : await importService.runRated();
    logger.log(`Rating import finished: ${JSON.stringify(summary)}`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('RatingImportScript');
  logger.error(
    error instanceof Error
      ? error.message
      : 'Rating import failed with an error',
  );
  process.exitCode = 1;
});
