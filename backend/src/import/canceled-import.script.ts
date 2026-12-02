import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import { ImportService } from './import.service';

async function main(): Promise<void> {
  const logger = new Logger('CanceledImportScript');
  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const importService = app.get(ImportService);
    const probe = await importService.probeCanceledStatusValue();

    if (!probe.ok) {
      throw new Error(
        `with_status=4 probe failed: ${JSON.stringify(probe.statuses)}`,
      );
    }

    const popular = await importService.runCanceled();
    logger.log(`Canceled popular import finished: ${JSON.stringify(popular)}`);

    const rated = await importService.runCanceledRated();
    logger.log(`Canceled rating import finished: ${JSON.stringify(rated)}`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('CanceledImportScript');
  logger.error(
    error instanceof Error ? error.message : 'Canceled import failed',
  );
  process.exitCode = 1;
});
