import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { BadgesService } from '../badges/badges.service';
import {
  isPuzzleOpen,
  puzzleWeek,
  currentWeekStart,
  weekIndex,
} from './puzzle-time';
import type {
  CurrentPuzzleResponse,
  GuessPuzzleResponse,
  PuzzleAttemptState,
  PuzzleGuessLogEntry,
  PuzzleSeriesSummary,
  PuzzleStatsResponse,
  SkipHintResponse,
} from './puzzles.types';

const MAX_TURNS = 5;
const TOTAL_HINTS = 4;
const POINTS_BY_TURN = [100, 80, 60, 40, 20] as const;
const SETTLEMENT_WEEKS = 260;

const COUNTRY_NAMES: Record<string, string> = {
  US: 'United States',
  GB: 'United Kingdom',
  CA: 'Canada',
  AU: 'Australia',
  NZ: 'New Zealand',
  IE: 'Ireland',
  DE: 'Germany',
  FR: 'France',
  ES: 'Spain',
  IT: 'Italy',
  PT: 'Portugal',
  NL: 'Netherlands',
  BE: 'Belgium',
  SE: 'Sweden',
  NO: 'Norway',
  DK: 'Denmark',
  FI: 'Finland',
  IS: 'Iceland',
  PL: 'Poland',
  RU: 'Russia',
  UA: 'Ukraine',
  TR: 'Turkey',
  IR: 'Iran',
  IL: 'Israel',
  IN: 'India',
  PK: 'Pakistan',
  JP: 'Japan',
  KR: 'South Korea',
  CN: 'China',
  HK: 'Hong Kong',
  TW: 'Taiwan',
  TH: 'Thailand',
  SG: 'Singapore',
  MY: 'Malaysia',
  ID: 'Indonesia',
  BR: 'Brazil',
  MX: 'Mexico',
  AR: 'Argentina',
  CL: 'Chile',
  CO: 'Colombia',
  ZA: 'South Africa',
  EG: 'Egypt',
  NG: 'Nigeria',
  SA: 'Saudi Arabia',
};

const SERIES_SUMMARY_SELECT = {
  tmdbId: true,
  title: true,
  originalTitle: true,
  posterPath: true,
  firstAirYear: true,
  type: true,
  voteAverage: true,
} satisfies Prisma.SeriesSelect;

interface PuzzleRow {
  id: number;
  number: number;
  seriesId: number;
  clues: string[];
  publishAt: Date;
  closesAt: Date;
}

interface PlayerIdentity {
  userId: number | null;
  guestToken: string | null;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function playerWhere(
  puzzleId: number,
  player: PlayerIdentity,
):
  | { puzzleId_userId: { puzzleId: number; userId: number } }
  | { puzzleId_guestToken: { puzzleId: number; guestToken: string } }
  | null {
  if (player.userId !== null) {
    return { puzzleId_userId: { puzzleId, userId: player.userId } };
  }

  if (player.guestToken) {
    return {
      puzzleId_guestToken: { puzzleId, guestToken: player.guestToken },
    };
  }

  return null;
}

function toAttemptState(attempt: {
  turnsUsed: number;
  hintsOpened: number;
  solved: boolean;
  points: number;
  finishedAt: Date | null;
  guessLog: Prisma.JsonValue | null;
}): PuzzleAttemptState {
  const guessLog: PuzzleGuessLogEntry[] = Array.isArray(attempt.guessLog)
    ? (attempt.guessLog as unknown as PuzzleGuessLogEntry[])
    : [];

  return {
    turnsUsed: attempt.turnsUsed,
    turnsLeft: Math.max(0, MAX_TURNS - attempt.turnsUsed),
    hintsOpened: attempt.hintsOpened,
    solved: attempt.solved,
    points: attempt.points,
    finished: attempt.finishedAt !== null,
    guessLog,
  };
}

function buildClues(series: {
  firstAirYear: number | null;
  lastAirYear: number | null;
  seasonCount: number;
  episodeCount: number;
  originCountry: string | null;
  originalLanguage: string | null;
  genres: { name: string }[];
  networks: { name: string }[];
  credits: { name: string; role: string; order: number | null }[];
}): string[] {
  const years = series.firstAirYear
    ? `${series.firstAirYear}–${series.lastAirYear ?? 'present'}`
    : 'Years unknown';
  const country = series.originCountry
    ? (COUNTRY_NAMES[series.originCountry] ?? series.originCountry)
    : 'Origin unknown';
  const genres = series.genres.map((genre) => genre.name).join(', ');
  const networks = series.networks.map((network) => network.name).join(', ');
  const cast = series.credits
    .filter((credit) => credit.role === 'CAST')
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  const creator = series.credits.find((credit) => credit.role === 'CREATOR');
  const personClue = cast[0]
    ? `Starring ${cast[0].name}`
    : creator
      ? `Created by ${creator.name}`
      : 'Cast unknown';

  return [
    `${country}, ${years}`,
    `${series.seasonCount} ${series.seasonCount === 1 ? 'season' : 'seasons'}, ${series.episodeCount} episodes`,
    genres ? `Genres: ${genres}` : 'Genres unknown',
    networks ? `Network: ${networks}` : 'Network unknown',
    personClue,
  ];
}

export function normalizeSeriesTitle(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

@Injectable()
export class PuzzlesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly badges?: BadgesService,
  ) {}

  async getCurrent(
    userId: number | null,
    guestToken?: string | null,
  ): Promise<CurrentPuzzleResponse> {
    const puzzle = await this.getOrCreateCurrentPuzzle();
    const player: PlayerIdentity = {
      userId,
      guestToken: userId === null ? guestToken?.trim() || null : null,
    };
    const where = playerWhere(puzzle.id, player);
    const attempt = where
      ? await this.prisma.puzzleAttempt.findUnique({ where })
      : null;
    const open = isPuzzleOpen(puzzle);
    const finished = attempt?.finishedAt !== null && attempt !== null;

    return {
      puzzle: {
        id: puzzle.id,
        number: puzzle.number,
        publishAt: puzzle.publishAt.toISOString(),
        closesAt: puzzle.closesAt.toISOString(),
        open,
        totalHints: TOTAL_HINTS,
        clues: attempt ? puzzle.clues.slice(0, attempt.hintsOpened) : [],
      },
      attempt: attempt ? toAttemptState(attempt) : null,
      answer: finished ? await this.findSeriesSummary(puzzle.seriesId) : null,
    };
  }

  async guess(
    userId: number | null,
    guestToken: string | null | undefined,
    puzzleId: number,
    guess: { seriesId?: number; title?: string },
  ): Promise<GuessPuzzleResponse> {
    const puzzle = await this.findPuzzle(puzzleId);

    if (!isPuzzleOpen(puzzle)) {
      throw new ForbiddenException('This puzzle is closed');
    }

    const player: PlayerIdentity = {
      userId,
      guestToken: userId === null ? guestToken?.trim() || null : null,
    };

    const result = await this.prisma.$transaction(async (tx) => {
      const attempt = await this.findOrCreateAttempt(tx, puzzle, player);

      await tx.$queryRaw`SELECT id FROM "PuzzleAttempt" WHERE id = ${attempt.id} FOR UPDATE`;

      const fresh = await tx.puzzleAttempt.findUnique({
        where: { id: attempt.id },
      });

      if (!fresh) {
        throw new ConflictException('Could not load your attempt');
      }

      if (fresh.finishedAt !== null) {
        throw new ConflictException('This puzzle is already finished');
      }

      if (fresh.turnsUsed >= MAX_TURNS) {
        throw new ConflictException('No turns left for this puzzle');
      }

      const trimmedTitle = guess.title?.trim();
      let guessed: { id: number; tmdbId: number; title: string } | null = null;

      if (guess.seriesId) {
        guessed = await tx.series.findUnique({
          where: { tmdbId: guess.seriesId },
          select: { id: true, tmdbId: true, title: true },
        });
      } else if (trimmedTitle) {
        guessed = await tx.series.findFirst({
          where: {
            OR: [
              { title: { equals: trimmedTitle, mode: 'insensitive' } },
              {
                originalTitle: {
                  equals: trimmedTitle,
                  mode: 'insensitive',
                },
              },
            ],
          },
          orderBy: { voteCount: 'desc' },
          select: { id: true, tmdbId: true, title: true },
        });

        if (!guessed) {
          const normalized = normalizeSeriesTitle(trimmedTitle);
          const candidates = normalized
            ? await tx.series.findMany({
                orderBy: { voteCount: 'desc' },
                select: {
                  id: true,
                  tmdbId: true,
                  title: true,
                  originalTitle: true,
                },
              })
            : [];
          const match = candidates.find(
            (series) =>
              normalizeSeriesTitle(series.title) === normalized ||
              normalizeSeriesTitle(series.originalTitle) === normalized,
          );

          guessed = match
            ? { id: match.id, tmdbId: match.tmdbId, title: match.title }
            : null;
        }
      }

      if (!guessed) {
        throw new NotFoundException('Series not found');
      }

      let correct = guessed.id === puzzle.seriesId;

      if (!correct) {
        // Same-title fallback (ticket 103): the player guesses by title, and
        // remakes share one title (Charmed 1998 vs Charmed 2018). The answer
        // series is excluded from suggestions, so the only "Charmed" the
        // player can pick is the reboot — naming the answer's title still
        // scores. The answer's title is only read server-side.
        correct = await this.isSameTitleAsAnswer(
          tx,
          guessed.title,
          puzzle.seriesId,
        );
      }
      const turnsUsed = fresh.turnsUsed + 1;
      const log = Array.isArray(fresh.guessLog)
        ? ([
            ...(fresh.guessLog as unknown as PuzzleGuessLogEntry[]),
          ] as PuzzleGuessLogEntry[])
        : [];
      log.push({ tmdbId: guessed.tmdbId, title: guessed.title, correct });
      const finished = correct || turnsUsed >= MAX_TURNS;
      const points = correct ? (POINTS_BY_TURN[turnsUsed - 1] ?? 0) : 0;
      // A wrong guess reveals the next hint for free — hints never cost a
      // turn, so the player always gets 5 guesses. The clue is the next
      // unrevealed one; once all 4 hints are open there is nothing new.
      const hintsOpened = correct
        ? fresh.hintsOpened
        : Math.min(fresh.hintsOpened + 1, TOTAL_HINTS);
      const revealedClue =
        !correct && hintsOpened > fresh.hintsOpened
          ? (puzzle.clues[fresh.hintsOpened] ?? null)
          : null;

      await tx.puzzleAttempt.update({
        where: { id: fresh.id },
        data: {
          turnsUsed,
          hintsOpened,
          solved: correct,
          points: correct ? points : fresh.points,
          finishedAt: finished ? new Date() : null,
          guessLog: log as unknown as Prisma.InputJsonValue,
        },
      });

      return {
        correct,
        turnsUsed,
        turnsLeft: MAX_TURNS - turnsUsed,
        points: correct ? points : null,
        finished,
        clue: revealedClue,
        hintsOpened,
        answer: finished
          ? await this.findSeriesSummary(puzzle.seriesId, tx)
          : null,
      };
    });

    if (result.finished && userId !== null) {
      try {
        await this.badges?.recheckPuzzles(userId);
      } catch {
        // Badge awards never block the puzzle result.
      }
    }

    return result;
  }

  async skip(
    userId: number | null,
    guestToken: string | null | undefined,
    puzzleId: number,
  ): Promise<SkipHintResponse> {
    const puzzle = await this.findPuzzle(puzzleId);

    if (!isPuzzleOpen(puzzle)) {
      throw new ForbiddenException('This puzzle is closed');
    }

    const player: PlayerIdentity = {
      userId,
      guestToken: userId === null ? guestToken?.trim() || null : null,
    };

    const result = await this.prisma.$transaction(async (tx) => {
      const attempt = await this.findOrCreateAttempt(tx, puzzle, player);

      await tx.$queryRaw`SELECT id FROM "PuzzleAttempt" WHERE id = ${attempt.id} FOR UPDATE`;

      const fresh = await tx.puzzleAttempt.findUnique({
        where: { id: attempt.id },
      });

      if (!fresh) {
        throw new ConflictException('Could not load your attempt');
      }

      if (fresh.finishedAt !== null) {
        throw new ConflictException('This puzzle is already finished');
      }

      if (fresh.turnsUsed >= MAX_TURNS) {
        throw new ConflictException('No turns left for this puzzle');
      }

      if (fresh.hintsOpened >= TOTAL_HINTS) {
        throw new ConflictException('No hints left for this puzzle');
      }

      const hintsOpened = fresh.hintsOpened + 1;
      const turnsUsed = fresh.turnsUsed + 1;
      // Ticket 103 (overrides ticket 84): the last hint does not end the
      // attempt — the player keeps the final guess (turn 5, 20 points).
      // The attempt only ends when the turns run out.
      const finished = turnsUsed >= MAX_TURNS;

      await tx.puzzleAttempt.update({
        where: { id: fresh.id },
        data: {
          hintsOpened,
          turnsUsed,
          finishedAt: finished ? new Date() : null,
        },
      });

      return {
        clue: puzzle.clues[hintsOpened - 1] ?? '',
        hintsOpened,
        turnsUsed,
        turnsLeft: MAX_TURNS - turnsUsed,
        finished,
      };
    });

    if (result.finished && userId !== null) {
      try {
        await this.badges?.recheckPuzzles(userId);
      } catch {
        // Badge awards never block the puzzle result.
      }
    }

    return result;
  }

  async suggest(
    puzzleId: number,
    query: string,
  ): Promise<{ items: PuzzleSeriesSummary[] }> {
    const puzzle = await this.findPuzzle(puzzleId);
    const q = query.trim();

    if (q.length < 2) {
      return { items: [] };
    }

    const items = await this.prisma.series.findMany({
      where: {
        id: { not: puzzle.seriesId },
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { originalTitle: { contains: q, mode: 'insensitive' } },
        ],
      },
      orderBy: [{ voteCount: 'desc' }],
      take: 8,
      select: SERIES_SUMMARY_SELECT,
    });

    return { items };
  }

  async stats(userId: number): Promise<PuzzleStatsResponse> {
    const attempts = await this.prisma.puzzleAttempt.findMany({
      where: { userId, finishedAt: { not: null } },
      select: {
        points: true,
        solved: true,
        puzzle: { select: { publishAt: true } },
      },
    });

    const totalPoints = attempts.reduce(
      (sum, attempt) => sum + attempt.points,
      0,
    );
    const won = attempts.filter((attempt) => attempt.solved).length;
    const weeks = new Set(
      attempts.map((attempt) => weekIndex(attempt.puzzle.publishAt)),
    );
    const currentWeek = weekIndex(currentWeekStart());

    return {
      totalPoints,
      played: attempts.length,
      won,
      lost: attempts.length - won,
      currentStreak: this.walkStreak(weeks, currentWeek),
      bestStreak: this.bestStreak(weeks),
    };
  }

  async share(
    userId: number | null,
    puzzleId: number,
    network: string,
  ): Promise<{ recorded: boolean }> {
    if (userId === null) {
      return { recorded: false };
    }

    const puzzle = await this.prisma.puzzle.findUnique({
      where: { id: puzzleId },
      select: { id: true },
    });

    if (!puzzle) {
      throw new NotFoundException('Puzzle not found');
    }

    await this.prisma.shareEvent.create({
      data: { userId, kind: network },
    });

    try {
      await this.badges?.recheckShares(userId);
    } catch {
      // Badge awards never block the share result.
    }

    return { recorded: true };
  }

  async claimGuestAttempts(
    userId: number,
    guestToken: string | null | undefined,
  ): Promise<number> {
    const token = guestToken?.trim();

    if (!token) {
      return 0;
    }

    // Claim every guest attempt — closed and in-progress alike. The transfer
    // only moves ownership, so an in-progress attempt keeps its turnsUsed,
    // hintsOpened, guessLog and points and the new account continues exactly
    // where the guest left off.
    const guestAttempts = await this.prisma.puzzleAttempt.findMany({
      where: { guestToken: token, userId: null },
      select: { id: true, puzzleId: true },
    });

    if (guestAttempts.length === 0) {
      return 0;
    }

    const owned = await this.prisma.puzzleAttempt.findMany({
      where: {
        userId,
        puzzleId: { in: guestAttempts.map((attempt) => attempt.puzzleId) },
      },
      select: { puzzleId: true },
    });
    const ownedPuzzles = new Set(owned.map((attempt) => attempt.puzzleId));
    const claimable = guestAttempts
      .filter((attempt) => !ownedPuzzles.has(attempt.puzzleId))
      .map((attempt) => attempt.id);

    if (claimable.length === 0) {
      return 0;
    }

    const result = await this.prisma.puzzleAttempt.updateMany({
      where: { id: { in: claimable } },
      data: { userId, guestToken: null },
    });

    return result.count;
  }

  private walkStreak(weeks: Set<number>, fromWeek: number): number {
    let streak = 0;
    let missed = 0;

    for (let week = fromWeek; week > fromWeek - SETTLEMENT_WEEKS; week -= 1) {
      if (weeks.has(week)) {
        streak += 1;
        missed = 0;
        continue;
      }

      if (week === fromWeek) {
        continue;
      }

      missed += 1;

      if (missed >= 2) {
        break;
      }
    }

    return streak;
  }

  private bestStreak(weeks: Set<number>): number {
    if (weeks.size === 0) {
      return 0;
    }

    const sorted = [...weeks].sort((a, b) => a - b);
    let best = 0;

    for (const start of sorted) {
      const run = this.walkStreak(weeks, start);
      best = Math.max(best, run);
    }

    return best;
  }

  private async findPuzzle(puzzleId: number): Promise<PuzzleRow> {
    const puzzle = await this.prisma.puzzle.findUnique({
      where: { id: puzzleId },
      select: {
        id: true,
        number: true,
        seriesId: true,
        clues: true,
        publishAt: true,
        closesAt: true,
      },
    });

    if (!puzzle) {
      throw new NotFoundException('Puzzle not found');
    }

    return puzzle;
  }

  private async getOrCreateCurrentPuzzle(): Promise<PuzzleRow> {
    const { publishAt, closesAt, number } = puzzleWeek();
    const existing = await this.prisma.puzzle.findUnique({
      where: { publishAt },
      select: {
        id: true,
        number: true,
        seriesId: true,
        clues: true,
        publishAt: true,
        closesAt: true,
      },
    });

    if (existing) {
      return existing;
    }

    const candidates = await this.prisma.$queryRaw<{ id: number }[]>`
      SELECT s.id AS id
      FROM "Series" s
      WHERE EXISTS (SELECT 1 FROM "Credit" c WHERE c."seriesId" = s.id)
      ORDER BY random()
      LIMIT 1
    `;

    if (candidates.length === 0) {
      throw new ServiceUnavailableException('Puzzle is unavailable right now');
    }

    const series = await this.prisma.series.findUnique({
      where: { id: candidates[0].id },
      select: {
        id: true,
        firstAirYear: true,
        lastAirYear: true,
        seasonCount: true,
        episodeCount: true,
        originCountry: true,
        originalLanguage: true,
        genres: { select: { name: true } },
        networks: { select: { name: true } },
        credits: {
          select: { name: true, role: true, order: true },
          orderBy: { order: 'asc' },
        },
      },
    });

    if (!series) {
      throw new ServiceUnavailableException('Puzzle is unavailable right now');
    }

    try {
      return await this.prisma.puzzle.create({
        data: {
          number,
          seriesId: series.id,
          clues: buildClues(series),
          publishAt,
          closesAt,
        },
        select: {
          id: true,
          number: true,
          seriesId: true,
          clues: true,
          publishAt: true,
          closesAt: true,
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const concurrent = await this.prisma.puzzle.findUnique({
          where: { publishAt },
          select: {
            id: true,
            number: true,
            seriesId: true,
            clues: true,
            publishAt: true,
            closesAt: true,
          },
        });

        if (concurrent) {
          return concurrent;
        }
      }

      throw error;
    }
  }

  /**
   * True when the guessed series shares the answer's normalized title
   * (title or originalTitle). Remakes/reboots carry the same title, so
   * picking the other series still names the answer.
   */
  private async isSameTitleAsAnswer(
    tx: Prisma.TransactionClient,
    guessedTitle: string,
    answerSeriesId: number,
  ): Promise<boolean> {
    const answer = await tx.series.findUnique({
      where: { id: answerSeriesId },
      select: { title: true, originalTitle: true },
    });

    if (!answer) {
      return false;
    }

    const normalized = normalizeSeriesTitle(guessedTitle);

    return (
      normalizeSeriesTitle(answer.title) === normalized ||
      normalizeSeriesTitle(answer.originalTitle) === normalized
    );
  }

  private async findSeriesSummary(
    seriesId: number,
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<PuzzleSeriesSummary | null> {
    return client.series.findUnique({
      where: { id: seriesId },
      select: SERIES_SUMMARY_SELECT,
    });
  }

  private async findOrCreateAttempt(
    tx: Prisma.TransactionClient,
    puzzle: PuzzleRow,
    player: PlayerIdentity,
  ) {
    const where = playerWhere(puzzle.id, player);

    if (!where) {
      throw new ForbiddenException('A guest token is required to play');
    }

    const existing = await tx.puzzleAttempt.findUnique({ where });

    if (existing) {
      return existing;
    }

    try {
      return await tx.puzzleAttempt.create({
        data: {
          puzzleId: puzzle.id,
          userId: player.userId,
          guestToken: player.guestToken,
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const concurrent = await tx.puzzleAttempt.findUnique({ where });

        if (concurrent) {
          return concurrent;
        }
      }

      throw error;
    }
  }
}
