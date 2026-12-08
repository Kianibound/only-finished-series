import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import { ReviewSweepService } from './review-sweep.service';
import { formatReviewSweepSummary } from './terminal-output';

/**
 * Review sweep: re-checks only the status-only entries in
 * backend/data/import-review.md — both sides say the show finished and
 * seasons/episodes/year all agree — against live TVmaze. The live
 * exact-ID check is the gate: a candidate imports only when TVmaze now
 * matches by exact ID (tvdb/imdb) and says finished. Title-only matches
 * stay in the file; the review file is rewritten with only unresolved
 * entries.
 *
 * The sweep never imports from file text alone, and it never calls the
 * recording verify() (which would write review entries on failure).
 *
 * Flags:
 *   --dry-run   live checks run (read-only), but nothing is imported
 *               and the file is not rewritten
 *
 * Usage:
 *   npm run import:review-sweep [-- --dry-run]
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');

  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn'],
  });

  try {
    const service = app.get(ReviewSweepService);
    const summary = await service.runReviewSweep({ dryRun });
    process.stdout.write(`${formatReviewSweepSummary(summary, { dryRun })}\n`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('ReviewSweepScript');
  logger.error(error instanceof Error ? error.message : 'Review sweep failed');
  process.exitCode = 1;
});
