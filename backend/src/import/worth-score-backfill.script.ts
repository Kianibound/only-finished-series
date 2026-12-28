import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import {
  parseBackfillArgs,
  WorthScoreBackfillService,
} from './worth-score-backfill.service';

/**
 * Worth-score backfill. Run from backend/ (after prisma:migrate):
 *   npm run backfill:worth-score -- --dry-run   plan + current coverage, no writes
 *   npm run backfill:worth-score                match ALL remaining series in one
 *                                               run (~45-60 min for ~7,400 at TMDB
 *                                               pacing), apply IMDb ratings/
 *                                               episodes, recompute scores
 *   npm run backfill:worth-score -- --limit 100 smaller bounded run
 *   npm run backfill:worth-score -- --refresh   retry unmatched, re-download IMDb
 *                                               datasets, refresh TMDB votes + IMDb data
 *   npm run backfill:worth-score -- --recompute-only
 *                                               only recompute stored scores
 * Re-running resumes from the checkpoint; the final coverage report
 * shows the real matched/rated/episode percentages.
 */
async function main(): Promise<void> {
  const logger = new Logger('WorthScoreBackfillScript');
  const options = parseBackfillArgs(process.argv.slice(2));
  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const service = app.get(WorthScoreBackfillService);
    const summary = await service.backfill(options);
    logger.log(`Worth-score backfill finished: ${JSON.stringify(summary)}`);

    if (summary.matchRemaining > 0) {
      logger.warn(
        `${summary.matchRemaining} series still need matching — ` +
          'run the same command again to continue.',
      );
    }
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('WorthScoreBackfillScript');
  logger.error(
    error instanceof Error ? error.message : 'Worth-score backfill failed',
  );
  process.exitCode = 1;
});
