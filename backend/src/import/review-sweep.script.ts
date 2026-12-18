import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import { ReviewSweepService } from './review-sweep.service';
import { formatReviewSweepSummary } from './terminal-output';

/**
 * Review sweep: re-checks three classes of entries in
 * backend/data/import-review.md — status-only entries (both sides say the
 * show finished and seasons/episodes/year all agree), TVmaze-not-found
 * entries (TVmaze has no record at all, TMDB says finished) and
 * lookup-error entries (the TVmaze lookup itself failed when listed) —
 * against
 * live TVmaze plus the local IMDb dataset. The two-of-three rule is the
 * gate: a candidate imports when any 2 of TMDB, TVmaze and IMDb agree it
 * finished. The review file is rewritten with only unresolved entries.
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
