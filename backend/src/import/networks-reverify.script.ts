import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import {
  NetworksReverifyService,
  TOP_NETWORK_SLUGS,
} from './networks-reverify.service';

/**
 * Top-10 networks coverage re-verify (ticket 76).
 *
 *   (default)              check every network, resuming from the state file
 *   --network=netflix,hbo  re-run only the listed networks
 *
 * State: data/networks-reverify-state.json (gitignored) — completed networks
 * are skipped on a resumed run. Report: data/networks-reverify-<date>.md.
 * A TMDB 403/429 stops the run without marking the network complete and
 * checkpoints the remaining ids (data/import-checkpoint.json); drain them
 * with any import script's --resume, or just re-run this script later.
 */
function parseNetworks(args: string[]): string[] | undefined {
  const slugs = args
    .filter((arg) => arg.startsWith('--network='))
    .flatMap((arg) => arg.slice('--network='.length).split(','))
    .map((slug) => slug.trim())
    .filter(Boolean);

  if (slugs.length === 0) {
    return undefined;
  }

  const knownSlugs = TOP_NETWORK_SLUGS as readonly string[];
  const unknown = slugs.filter((slug) => !knownSlugs.includes(slug));

  if (unknown.length > 0) {
    throw new Error(`Unknown network slug(s): ${unknown.join(', ')}`);
  }

  return slugs;
}

async function main(): Promise<void> {
  const logger = new Logger('NetworksReverifyScript');
  const networks = parseNetworks(process.argv.slice(2));
  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const service = app.get(NetworksReverifyService);
    const summary = await service.run({ networks });
    logger.log(
      `Networks re-verify finished: ${JSON.stringify({
        reportPath: summary.reportPath,
        complete: summary.complete,
        totals: summary.totals,
      })}`,
    );

    if (!summary.complete) {
      logger.warn(
        `Partial run: ${summary.networks.length}/${TOP_NETWORK_SLUGS.length} networks processed`,
      );
    }

    if (!summary.totals.reconciled) {
      logger.warn(
        'Coverage totals are not reconciled (see the report for the per-network mismatch)',
      );
      process.exitCode = 2;
    }
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('NetworksReverifyScript');
  logger.error(
    error instanceof Error ? error.message : 'Networks re-verify failed',
  );
  process.exitCode = 1;
});
