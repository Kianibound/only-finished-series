import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import { ImportService } from './import.service';

async function main(): Promise<void> {
  const logger = new Logger('ImportScript');
  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const importService = app.get(ImportService);
    const summary = await importService.run();
    logger.log(`Import finished: ${JSON.stringify(summary)}`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('ImportScript');
  logger.error(
    error instanceof Error ? error.message : 'Import failed with an error',
  );
  process.exitCode = 1;
});
