import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import { ImportService } from './import.service';

const FARGO_TMDB_ID = 60622;

async function main(): Promise<void> {
  const logger = new Logger('FargoImportScript');
  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const importService = app.get(ImportService);
    const summary = await importService.runForcedImport(FARGO_TMDB_ID);
    logger.log(`Fargo import finished: ${JSON.stringify(summary)}`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('FargoImportScript');
  logger.error(
    error instanceof Error
      ? error.message
      : 'Fargo import failed with an error',
  );
  process.exitCode = 1;
});
