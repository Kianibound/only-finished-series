import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DatabaseModule } from '../database/database.module';
import { PrismaService } from '../database/prisma.service';

/**
 * Local, read-only debug helper for manual puzzle testing (ticket 78).
 *
 * Prints the answer of the current puzzle (latest row by `publishAt`) so a
 * tester can walk the guess → points → celebration → share flow without
 * playing. It never writes, never creates a puzzle, and is never exposed
 * through the API or the frontend.
 */
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), DatabaseModule],
})
class PuzzleAnswerScriptModule {}

async function main(): Promise<void> {
  const logger = new Logger('PuzzleAnswerScript');

  if (process.env.NODE_ENV === 'production') {
    logger.error(
      'puzzle:answer is a local debug tool and must never run against production.',
    );
    process.exitCode = 1;
    return;
  }

  const app = await NestFactory.createApplicationContext(
    PuzzleAnswerScriptModule,
    { logger: ['error', 'warn', 'log'] },
  );

  try {
    const prisma = app.get(PrismaService);
    const puzzle = await prisma.puzzle.findFirst({
      orderBy: { publishAt: 'desc' },
      select: {
        number: true,
        publishAt: true,
        series: {
          select: {
            title: true,
            originalTitle: true,
            tmdbId: true,
            firstAirYear: true,
          },
        },
      },
    });

    if (!puzzle) {
      logger.log('No puzzle yet — open /puzzles once first');
      return;
    }

    const { series } = puzzle;

    logger.log(`Puzzle #${puzzle.number}`);
    logger.log(`  Answer:         ${series.title}`);

    if (series.originalTitle !== series.title) {
      logger.log(`  Original title: ${series.originalTitle}`);
    }

    logger.log(`  TMDB id:        ${series.tmdbId}`);
    logger.log(`  First air year: ${series.firstAirYear ?? 'unknown'}`);
    logger.log(`  Publish date:   ${puzzle.publishAt.toISOString()}`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('PuzzleAnswerScript');
  logger.error(
    error instanceof Error ? error.message : 'Puzzle answer lookup failed',
  );
  process.exitCode = 1;
});
