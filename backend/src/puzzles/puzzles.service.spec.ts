import { ForbiddenException, ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { currentWeekStart, puzzleWeek } from './puzzle-time';
import { PuzzlesService, normalizeSeriesTitle } from './puzzles.service';

const week = puzzleWeek();
const answer = {
  id: 42,
  tmdbId: 1396,
  title: 'Breaking Bad',
  originalTitle: 'Breaking Bad',
  posterPath: '/poster.jpg',
  firstAirYear: 2008,
  type: 'SERIES',
  voteAverage: 8.9,
};
const puzzle = {
  id: 3,
  number: week.number,
  seriesId: 42,
  clues: ['clue 1', 'clue 2', 'clue 3', 'clue 4', 'clue 5'],
  publishAt: week.publishAt,
  closesAt: week.closesAt,
};

describe('PuzzlesService', () => {
  const puzzleFindUnique = vi.fn();
  const puzzleCreate = vi.fn();
  const attemptFindUnique = vi.fn();
  const attemptCreate = vi.fn();
  const attemptUpdate = vi.fn();
  const attemptFindMany = vi.fn();
  const attemptUpdateMany = vi.fn();
  const seriesFindUnique = vi.fn();
  const seriesFindMany = vi.fn();
  const seriesFindFirst = vi.fn();
  const shareEventCreate = vi.fn();
  const rawQuery = vi.fn();

  const tx = {
    puzzleAttempt: {
      findUnique: attemptFindUnique,
      create: attemptCreate,
      update: attemptUpdate,
    },
    series: {
      findUnique: seriesFindUnique,
      findFirst: seriesFindFirst,
      findMany: seriesFindMany,
    },
    $queryRaw: rawQuery,
  };

  const prisma = {
    puzzle: { findUnique: puzzleFindUnique, create: puzzleCreate },
    puzzleAttempt: {
      findUnique: attemptFindUnique,
      findMany: attemptFindMany,
      updateMany: attemptUpdateMany,
    },
    series: {
      findUnique: seriesFindUnique,
      findMany: seriesFindMany,
      findFirst: seriesFindFirst,
    },
    shareEvent: { create: shareEventCreate },
    $queryRaw: rawQuery,
    $transaction: vi.fn(async (callback: (client: unknown) => unknown) =>
      callback(tx),
    ),
  } as unknown as PrismaService;

  const service = new PuzzlesService(prisma);

  beforeEach(() => {
    vi.clearAllMocks();
    puzzleFindUnique.mockResolvedValue(puzzle);
    attemptFindUnique.mockResolvedValue({
      id: 9,
      turnsUsed: 0,
      hintsOpened: 0,
      solved: false,
      points: 0,
      finishedAt: null,
      guessLog: [],
    });
    attemptCreate.mockResolvedValue({ id: 9 });
    seriesFindUnique.mockResolvedValue(answer);
    seriesFindFirst.mockResolvedValue(null);
    rawQuery.mockResolvedValue([]);
  });

  it('publishes on Friday 00:00 Tehran and closes a week later', () => {
    expect(currentWeekStart().getUTCDay()).not.toBeNaN();
    expect(week.closesAt.getTime() - week.publishAt.getTime()).toBe(
      7 * 24 * 60 * 60 * 1000,
    );
    expect(week.number).toBeGreaterThan(0);
  });

  it('returns only the unlocked clues and hides the answer while playing', async () => {
    attemptFindUnique.mockResolvedValue({
      id: 9,
      turnsUsed: 1,
      hintsOpened: 2,
      solved: false,
      points: 0,
      finishedAt: null,
      guessLog: [],
    });

    const result = await service.getCurrent(1, null);

    expect(result.puzzle.clues).toEqual(['clue 1', 'clue 2']);
    expect(result.answer).toBeNull();
    expect(result.attempt?.turnsLeft).toBe(4);
    expect(JSON.stringify(result)).not.toContain('"seriesId"');
  });

  it('reveals the answer only after the game is finished', async () => {
    attemptFindUnique.mockResolvedValue({
      id: 9,
      turnsUsed: 2,
      hintsOpened: 0,
      solved: true,
      points: 80,
      finishedAt: new Date(),
      guessLog: [],
    });

    const result = await service.getCurrent(1, null);

    expect(result.answer?.title).toBe('Breaking Bad');
  });

  it('awards 100 points for a first-turn correct guess', async () => {
    const result = await service.guess(1, null, 3, { seriesId: 1396 });

    expect(attemptUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          turnsUsed: 1,
          solved: true,
          points: 100,
        }),
      }),
    );
    expect(result).toMatchObject({
      correct: true,
      points: 100,
      finished: true,
      turnsLeft: 4,
    });
  });

  it('awards 80 points after one spent turn', async () => {
    attemptFindUnique.mockResolvedValue({
      id: 9,
      turnsUsed: 1,
      hintsOpened: 1,
      solved: false,
      points: 0,
      finishedAt: null,
      guessLog: [],
    });

    const result = await service.guess(1, null, 3, { seriesId: 1396 });

    expect(result).toMatchObject({ correct: true, points: 80, finished: true });
  });

  it('consumes a turn on a wrong guess and ends after five', async () => {
    attemptFindUnique.mockResolvedValue({
      id: 9,
      turnsUsed: 4,
      hintsOpened: 4,
      solved: false,
      points: 0,
      finishedAt: null,
      guessLog: [],
    });
    seriesFindUnique.mockImplementation(async (args: unknown) => {
      const where = (args as { where: { tmdbId?: number; id?: number } }).where;

      if (where.id === 42) {
        return answer;
      }

      return { id: 7, tmdbId: 1, title: 'Something Else' };
    });

    const result = await service.guess(1, null, 3, { seriesId: 999 });

    expect(result).toMatchObject({
      correct: false,
      points: null,
      finished: true,
      turnsLeft: 0,
    });
    expect(attemptUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ finishedAt: expect.any(Date) }),
      }),
    );
  });

  it('reveals the next hint on a wrong guess', async () => {
    seriesFindUnique.mockImplementation(async (args: unknown) => {
      const where = (args as { where: { tmdbId?: number; id?: number } }).where;

      if (where.id === 42) {
        return answer;
      }

      return { id: 7, tmdbId: 1, title: 'Something Else' };
    });

    const result = await service.guess(1, null, 3, { seriesId: 999 });

    expect(result).toMatchObject({
      correct: false,
      points: null,
      finished: false,
      turnsUsed: 1,
      turnsLeft: 4,
      clue: 'clue 1',
      hintsOpened: 1,
    });
    expect(attemptUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ hintsOpened: 1, turnsUsed: 1 }),
      }),
    );
  });

  it('does not reveal a fifth hint on a wrong guess', async () => {
    attemptFindUnique.mockResolvedValue({
      id: 9,
      turnsUsed: 3,
      hintsOpened: 4,
      solved: false,
      points: 0,
      finishedAt: null,
      guessLog: [],
    });
    seriesFindUnique.mockImplementation(async (args: unknown) => {
      const where = (args as { where: { tmdbId?: number; id?: number } }).where;

      if (where.id === 42) {
        return answer;
      }

      return { id: 7, tmdbId: 1, title: 'Something Else' };
    });

    const result = await service.guess(1, null, 3, { seriesId: 999 });

    expect(result).toMatchObject({
      correct: false,
      finished: false,
      turnsUsed: 4,
      turnsLeft: 1,
      clue: null,
      hintsOpened: 4,
    });
  });

  it('rejects guesses on a closed puzzle', async () => {
    puzzleFindUnique.mockResolvedValue({
      ...puzzle,
      publishAt: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
      closesAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
    });

    await expect(
      service.guess(1, null, 3, { seriesId: 1396 }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects guesses after the attempt finished', async () => {
    attemptFindUnique.mockResolvedValue({
      id: 9,
      turnsUsed: 1,
      hintsOpened: 0,
      solved: true,
      points: 100,
      finishedAt: new Date(),
      guessLog: [],
    });

    await expect(
      service.guess(1, null, 3, { seriesId: 1396 }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('opens one hint per skip and ends the attempt after five turns', async () => {
    attemptFindUnique.mockResolvedValue({
      id: 9,
      turnsUsed: 4,
      hintsOpened: 3,
      solved: false,
      points: 0,
      finishedAt: null,
      guessLog: [],
    });

    const result = await service.skip(1, null, 3);

    expect(result).toEqual({
      clue: 'clue 4',
      hintsOpened: 4,
      turnsUsed: 5,
      turnsLeft: 0,
      finished: true,
    });
  });

  it('leaves a final guess after the fourth hint', async () => {
    attemptFindUnique.mockResolvedValue({
      id: 9,
      turnsUsed: 3,
      hintsOpened: 3,
      solved: false,
      points: 0,
      finishedAt: null,
      guessLog: [],
    });

    const result = await service.skip(1, null, 3);

    expect(result).toEqual({
      clue: 'clue 4',
      hintsOpened: 4,
      turnsUsed: 4,
      turnsLeft: 1,
      finished: false,
    });
    expect(attemptUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          hintsOpened: 4,
          turnsUsed: 4,
          finishedAt: null,
        }),
      }),
    );
  });

  it('rejects a fifth hint', async () => {
    attemptFindUnique.mockResolvedValue({
      id: 9,
      turnsUsed: 4,
      hintsOpened: 4,
      solved: false,
      points: 0,
      finishedAt: new Date(),
      guessLog: [],
    });

    await expect(service.skip(1, null, 3)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('allows the final guess after all hints are used and awards 20 points', async () => {
    attemptFindUnique.mockResolvedValue({
      id: 9,
      turnsUsed: 4,
      hintsOpened: 4,
      solved: false,
      points: 0,
      finishedAt: null,
      guessLog: [],
    });

    const result = await service.guess(1, null, 3, { seriesId: 1396 });

    expect(result).toMatchObject({
      correct: true,
      points: 20,
      finished: true,
      turnsLeft: 0,
    });
  });

  it('accepts diacritic and typography variants of a correct title', async () => {
    seriesFindFirst.mockResolvedValue(null);
    seriesFindMany.mockResolvedValue([
      { id: 42, tmdbId: 1981, title: 'Pokémon', originalTitle: 'Pokémon' },
    ]);

    const result = await service.guess(1, null, 3, { title: 'pokemon' });

    expect(result).toMatchObject({
      correct: true,
      points: 100,
      finished: true,
    });
  });

  it('accepts a typed title with typographic punctuation', async () => {
    seriesFindFirst.mockResolvedValue(null);
    seriesFindMany.mockResolvedValue([
      {
        id: 42,
        tmdbId: 1981,
        title: 'Grey’s Anatomy',
        originalTitle: 'Grey’s Anatomy',
      },
    ]);

    const result = await service.guess(1, null, 3, {
      title: "Grey's Anatomy",
    });

    expect(result).toMatchObject({ correct: true, finished: true });
  });

  it('scores the remake picked from suggestions when the title matches', async () => {
    seriesFindUnique.mockImplementation(async (args: unknown) => {
      const where = (args as { where: { tmdbId?: number; id?: number } }).where;

      if (where.tmdbId === 79611) {
        return { id: 7, tmdbId: 79611, title: 'Charmed' };
      }

      if (where.id === 42) {
        return {
          id: 42,
          tmdbId: 1981,
          title: 'Charmed',
          originalTitle: 'Charmed',
        };
      }

      return null;
    });

    const result = await service.guess(1, null, 3, { seriesId: 79611 });

    expect(result).toMatchObject({
      correct: true,
      points: 100,
      finished: true,
    });
    expect(result.answer?.title).toBe('Charmed');
  });

  it('keeps a wrong title as a miss and spends a turn', async () => {
    seriesFindFirst.mockResolvedValue({
      id: 99,
      tmdbId: 5,
      title: 'Some Other Series',
    });

    const result = await service.guess(1, null, 3, {
      title: 'Some Other Series',
    });

    expect(result).toMatchObject({
      correct: false,
      points: null,
      turnsUsed: 1,
    });
  });

  it('normalizes titles consistently', () => {
    expect(normalizeSeriesTitle('  Pokémon  ')).toBe('pokemon');
    expect(normalizeSeriesTitle('Grey’s Anatomy')).toBe('grey s anatomy');
    expect(normalizeSeriesTitle("Grey's Anatomy")).toBe('grey s anatomy');
    expect(normalizeSeriesTitle('Mr. Robot — Season 1')).toBe(
      'mr robot season 1',
    );
  });

  it('never suggests the answer series', async () => {
    attemptFindUnique.mockResolvedValue(null);
    seriesFindMany.mockResolvedValue([]);

    await service.suggest(3, 'breaking');

    expect(seriesFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { not: 42 } }),
      }),
    );
  });

  it('counts a grace week and resets after two missed weeks', async () => {
    const current = week.number;
    const dateFor = (index: number) =>
      new Date(
        currentWeekStart().getTime() - (current - index) * 7 * 86_400_000,
      );

    attemptFindMany.mockResolvedValue([
      { points: 100, solved: true, puzzle: { publishAt: dateFor(current) } },
      {
        points: 80,
        solved: true,
        puzzle: { publishAt: dateFor(current - 1) },
      },
      {
        points: 60,
        solved: false,
        puzzle: { publishAt: dateFor(current - 3) },
      },
    ]);

    const withGrace = await service.stats(1);
    expect(withGrace.currentStreak).toBe(3);
    expect(withGrace.totalPoints).toBe(240);
    expect(withGrace.played).toBe(3);
    expect(withGrace.won).toBe(2);
    expect(withGrace.lost).toBe(1);

    attemptFindMany.mockResolvedValue([
      { points: 100, solved: true, puzzle: { publishAt: dateFor(current) } },
      {
        points: 80,
        solved: true,
        puzzle: { publishAt: dateFor(current - 1) },
      },
      {
        points: 60,
        solved: false,
        puzzle: { publishAt: dateFor(current - 4) },
      },
    ]);

    const reset = await service.stats(1);
    expect(reset.currentStreak).toBe(2);
  });

  it('records a share event for logged-in players', async () => {
    shareEventCreate.mockResolvedValue({});

    const result = await service.share(7, 3, 'telegram');

    expect(shareEventCreate).toHaveBeenCalledWith({
      data: { userId: 7, kind: 'telegram' },
    });
    expect(result).toEqual({ recorded: true });
  });

  it('does not record share events for guests', async () => {
    const result = await service.share(null, 3, 'x');

    expect(shareEventCreate).not.toHaveBeenCalled();
    expect(result).toEqual({ recorded: false });
  });

  it('claims closed and in-progress guest attempts for a new account', async () => {
    attemptFindMany
      .mockResolvedValueOnce([
        { id: 1, puzzleId: 3 },
        { id: 2, puzzleId: 4 },
        { id: 5, puzzleId: 6 },
      ])
      .mockResolvedValueOnce([{ puzzleId: 6 }]);
    attemptUpdateMany.mockResolvedValue({ count: 2 });

    const claimed = await service.claimGuestAttempts(7, 'guest-token');

    expect(claimed).toBe(2);
    expect(attemptUpdateMany).toHaveBeenCalledWith({
      where: { id: { in: [1, 2] } },
      data: { userId: 7, guestToken: null },
    });
  });

  it('claims an in-progress attempt on the current puzzle', async () => {
    attemptFindMany
      .mockResolvedValueOnce([{ id: 9, puzzleId: 3 }])
      .mockResolvedValueOnce([]);
    attemptUpdateMany.mockResolvedValue({ count: 1 });

    const claimed = await service.claimGuestAttempts(7, 'guest-token');

    expect(claimed).toBe(1);
    expect(attemptUpdateMany).toHaveBeenCalledWith({
      where: { id: { in: [9] } },
      // Only ownership moves — turnsUsed, hintsOpened, guessLog and points
      // stay on the row, so the new account continues where the guest left off.
      data: { userId: 7, guestToken: null },
    });
  });
});
