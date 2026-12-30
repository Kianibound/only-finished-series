import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import { ImportService } from './import.service';

/**
 * Good finished series sweep: every Ended AND Canceled series with
 * TMDB rating >= 7 and >= 100 votes, most-voted first (thresholds and
 * reasoning in good-rated-import.ts). This replaces the old one-pass
 * top-1000-by-average rating import as the way to fill catalogue gaps
 * with good older series; the weekly check still covers new finales.
 *
 * Known series are skipped before any detail fetch, each run checks
 * at most --limit new candidates (default 300, max 1000) and
 * checkpoints the rest, and every candidate passes the normal
 * mapping + 2-of-3 verification pipeline before import.
 *
 * Flags:
 *   --dry-run    discover + print the candidate/coverage estimate;
 *                import nothing, write nothing (run this first)
 *   --limit N    new candidates checked this run (default 300)
 *   --resume     process the checkpoint's remaining ids (same cap)
 *                instead of discovering
 *
 * Usage:
 *   npm run import:good -- --dry-run
 *   npm run import:good
 *   npm run import:good -- --resume   (repeat until checkpoint is 0)
 */
function parseLimit(args: string[]): number | undefined {
  const flagIndex = args.indexOf('--limit');

  if (flagIndex !== -1) {
    if (flagIndex + 1 >= args.length) {
      return undefined;
    }

    const parsed = Number(args[flagIndex + 1]);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  const equalsArg = args.find((arg) => arg.startsWith('--limit='));

  if (!equalsArg) {
    return undefined;
  }

  const parsed = Number(equalsArg.split('=')[1]);
  return Number.isFinite(parsed) ? parsed : undefined;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const resume = args.includes('--resume');
  const limit = parseLimit(args);

  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn'],
  });

  try {
    const importService = app.get(ImportService);
    const summary = await importService.runGoodRated({
      dryRun,
      resume,
      limit,
    });
    // wouldCheck can hold 300 entries; the service already printed
    // the human-readable estimate, so keep the JSON summary compact.
    const { wouldCheck, ...compact } = summary;
    process.stdout.write(
      `Good-rated ${dryRun ? 'dry run' : resume ? 'resume' : 'import'} ` +
        `finished: ${JSON.stringify({
          ...compact,
          ...(wouldCheck ? { wouldCheckCount: wouldCheck.length } : {}),
        })}\n`,
    );

    if (!dryRun && (summary.checkpointRemaining ?? 0) > 0) {
      process.stdout.write(
        `${summary.checkpointRemaining} series remain in the ` +
          'checkpoint — run `npm run import:good -- --resume` to ' +
          'continue.\n',
      );
    }
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('GoodRatedImportScript');
  logger.error(
    error instanceof Error ? error.message : 'Good-rated import failed',
  );
  process.exitCode = 1;
});
