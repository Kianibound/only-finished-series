import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import { ImportService } from './import.service';
import { formatWeeklyCheckSummary } from './terminal-output';

/**
 * Weekly check for newly finished series.
 *
 * Discovers ended/canceled shows whose finale aired inside the window
 * (default 14 days), skips ids already in the DB, and runs the rest
 * through the normal import pipeline (verify -> upsert; unverified go to
 * the review list). Stateless and window-based: it never backfills old
 * missed series.
 *
 * Output is a pretty terminal UX (progress line + final summary block)
 * instead of Nest logs: the app context runs with only error/warn logs
 * and the service runs in quiet mode.
 *
 * Flags:
 *   --dry-run        print the candidates and the summary; import nothing,
 *                    write nothing (no review entries either)
 *   --since-days N   window in days (default 14; invalid values fall back
 *                    to 14, values above 365 are capped at 365; windows
 *                    over 31 days are discovered in sub-window chunks)
 *   --resume         process the remaining ids in
 *                    data/import-checkpoint.json (written when a run
 *                    stopped on TMDB 403/429 or queued transient
 *                    failures) instead of discovering
 *
 * Usage:
 *   npm run import:weekly [-- --dry-run] [-- --since-days 7] [-- --resume]
 */
function parseSinceDays(args: string[]): number | undefined {
  const flagIndex = args.indexOf('--since-days');

  if (flagIndex !== -1) {
    if (flagIndex + 1 >= args.length) {
      return undefined;
    }

    const parsed = Number(args[flagIndex + 1]);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  const equalsArg = args.find((arg) => arg.startsWith('--since-days='));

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
  const sinceDays = parseSinceDays(args);

  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn'],
  });

  try {
    const importService = app.get(ImportService);
    const summary = await importService.runWeeklyCheck({
      sinceDays,
      dryRun,
      resume,
    });
    process.stdout.write(`${formatWeeklyCheckSummary(summary, { dryRun })}\n`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('WeeklyCheckScript');
  logger.error(error instanceof Error ? error.message : 'Weekly check failed');
  process.exitCode = 1;
});
