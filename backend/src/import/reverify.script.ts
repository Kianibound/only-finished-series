import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import { ReverifyService } from './reverify.service';

/**
 * Batch re-verification of the review list (ticket 47).
 *
 * Modes:
 *   --classify  print the review-file issue distribution (no API calls)
 *   --dry-run   print the full verdict table; imports nothing, writes nothing
 *   --in-db     re-check every series already in the DB (report only, never deletes)
 *   (default)   import confirmed entries, rewrite the review file, write the log
 *
 * Rollback for a wrongly imported series (manual, after checking the report):
 *   the Prisma schema cascades seasons/credits/comments/watchlist items when a
 *   series is deleted, so a targeted removal is:
 *     prisma.series.delete({ where: { tmdbId: <id> } })
 *   Use the decision log to pick the id; never bulk-delete.
 */
async function main(): Promise<void> {
  const logger = new Logger('ReverifyScript');
  const args = process.argv.slice(2);
  const classify = args.includes('--classify');
  const dryRun = args.includes('--dry-run');
  const inDb = args.includes('--in-db');

  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const service = app.get(ReverifyService);

    if (classify) {
      const distribution = await service.classify();
      logger.log(`Review issue distribution: ${JSON.stringify(distribution)}`);
      return;
    }

    if (inDb) {
      const report = await service.runInDb();
      logger.log(
        `In-DB report-only pass finished: ${report.length} series not confirmed finished (nothing deleted)`,
      );
      return;
    }

    const summary = await service.runReview(dryRun);
    logger.log(
      `Re-verify ${dryRun ? 'dry run' : 'run'} finished: ${JSON.stringify(
        summary,
      )}`,
    );
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('ReverifyScript');
  logger.error(error instanceof Error ? error.message : 'Re-verify failed');
  process.exitCode = 1;
});
