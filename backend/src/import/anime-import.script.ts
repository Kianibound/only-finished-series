import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImportModule } from './import.module';
import { ImportService } from './import.service';

const MISSING_ANIME_TMDB_IDS = [
  1429, // Attack on Titan
  24835, // Clannad
  39434, // Anohana
  37527, // Chobits
  42821, // Welcome to the N.H.K.
  58237, // Silver Spoon
  46298, // Hunter x Hunter
  30669, // Yu Yu Hakusho
  61459, // Parasyte -the maxim-
  5895, // FLCL
];

async function main(): Promise<void> {
  const logger = new Logger('AnimeImportScript');
  const app = await NestFactory.createApplicationContext(ImportModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const importService = app.get(ImportService);
    const summary = await importService.importByIds(MISSING_ANIME_TMDB_IDS);
    logger.log(`Anime import finished: ${JSON.stringify(summary)}`);

    // Documented one-off (ticket 46, same pattern as ticket 29c): Attack on
    // Titan's TMDB and TVmaze season counts now agree, but the episode counts
    // differ by two specials (TMDB 87 vs TVmaze 89). Import it with only the
    // episodeCount mismatch waived; every other field still has to agree.
    const attackOnTitan = await importService.runForcedImport(1429, [
      'episodeCount',
    ]);
    logger.log(
      `Attack on Titan exception import: ${JSON.stringify(attackOnTitan)}`,
    );
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('AnimeImportScript');
  logger.error(error instanceof Error ? error.message : 'Anime import failed');
  process.exitCode = 1;
});
