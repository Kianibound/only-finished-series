import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../database/prisma.service';
import type { TurnstileService } from '../common/turnstile.service';
import { CommentRateLimiter } from './comment-rate-limiter';
import { CommentsService } from './comments.service';
import { SpamFilterService } from './spam-filter.service';

describe('CommentsService', () => {
  const seriesFindUnique = vi.fn();
  const seriesFindMany = vi.fn();
  const commentFindUnique = vi.fn();
  const commentCreate = vi.fn();
  const commentFindMany = vi.fn();
  const commentCount = vi.fn();
  const commentDelete = vi.fn();
  const commentUpdate = vi.fn();
  const commentGroupBy = vi.fn();
  const commentReportCreate = vi.fn();
  const commentReportCount = vi.fn();
  const commentVoteGroupBy = vi.fn();
  const commentVoteFindUnique = vi.fn();
  const commentVoteCreate = vi.fn();
  const commentVoteDelete = vi.fn();
  const commentVoteUpdate = vi.fn();
  const commentVoteFindMany = vi.fn();
  const userFindUnique = vi.fn();
  const transaction = vi.fn(async (operations: unknown[]) =>
    Promise.all(operations),
  );
  const assertAllowed = vi.fn();
  const assertClean = vi.fn();
  const assertHuman = vi.fn();
  const turnstileAssertValid = vi.fn();

  const prisma = {
    $transaction: transaction,
    series: {
      findUnique: seriesFindUnique,
      findMany: seriesFindMany,
    },
    comment: {
      findUnique: commentFindUnique,
      create: commentCreate,
      findMany: commentFindMany,
      count: commentCount,
      delete: commentDelete,
      update: commentUpdate,
      groupBy: commentGroupBy,
    },
    commentReport: {
      create: commentReportCreate,
      count: commentReportCount,
    },
    commentVote: {
      groupBy: commentVoteGroupBy,
      findUnique: commentVoteFindUnique,
      create: commentVoteCreate,
      delete: commentVoteDelete,
      update: commentVoteUpdate,
      findMany: commentVoteFindMany,
    },
    user: {
      findUnique: userFindUnique,
    },
  } as unknown as PrismaService;

  const rateLimiter = { assertAllowed } as unknown as CommentRateLimiter;
  const spamFilter = {
    assertHuman,
    assertClean,
  } as unknown as SpamFilterService;
  const turnstile = {
    assertValid: turnstileAssertValid,
  } as unknown as TurnstileService;
  const service = new CommentsService(
    prisma,
    rateLimiter,
    spamFilter,
    turnstile,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    seriesFindUnique.mockResolvedValue({ id: 1 });
    assertAllowed.mockReturnValue(undefined);
    assertHuman.mockReturnValue(undefined);
    assertClean.mockReturnValue(undefined);
    turnstileAssertValid.mockResolvedValue(undefined);
    commentDelete.mockResolvedValue({});
    commentUpdate.mockResolvedValue({});
    commentReportCreate.mockResolvedValue({});
    commentGroupBy.mockResolvedValue([]);
    seriesFindMany.mockResolvedValue([]);
    commentVoteGroupBy.mockResolvedValue([]);
  });

  it('creates a comment after series, spam, captcha, and rate checks', async () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    commentCreate.mockResolvedValue({
      id: 10,
      body: 'Hello',
      isSpoiler: false,
      createdAt,
      user: { id: 2, name: 'Reader' },
    });

    const result = await service.create(2, 1396, 'Hello', false, {
      ip: '203.0.113.5',
      honeypot: '',
      turnstileToken: 'token',
    });

    expect(assertHuman).toHaveBeenCalledWith('');
    expect(assertClean).toHaveBeenCalledWith('Hello');
    expect(turnstileAssertValid).toHaveBeenCalledWith('token');
    expect(assertAllowed).toHaveBeenCalledWith(2, '203.0.113.5');
    expect(commentCreate).toHaveBeenCalledWith({
      data: { userId: 2, seriesId: 1, body: 'Hello', isSpoiler: false },
      select: expect.any(Object),
    });
    expect(result).toMatchObject({ id: 10, body: 'Hello', isSpoiler: false });
  });

  it('stores the spoiler flag on creation', async () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    commentCreate.mockResolvedValue({
      id: 11,
      body: 'Spoilers',
      isSpoiler: true,
      createdAt,
      user: { id: 2, name: 'Reader' },
    });

    const result = await service.create(2, 1396, 'Spoilers', true);

    expect(assertAllowed).toHaveBeenCalledWith(2, undefined);
    expect(commentCreate).toHaveBeenCalledWith({
      data: { userId: 2, seriesId: 1, body: 'Spoilers', isSpoiler: true },
      select: expect.any(Object),
    });
    expect(result).toMatchObject({ id: 11, isSpoiler: true });
  });

  it('rejects a honeypot-filled submission before touching the database', async () => {
    assertHuman.mockImplementation(() => {
      throw new BadRequestException('Your comment was rejected.');
    });

    await expect(
      service.create(2, 1396, 'Hello', false, { honeypot: 'bot' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(commentCreate).not.toHaveBeenCalled();
  });

  it('rejects a keyword-blocked comment', async () => {
    assertClean.mockImplementation(() => {
      throw new BadRequestException(
        'This comment contains content that is not allowed.',
      );
    });

    await expect(
      service.create(2, 1396, 'buy crypto now', false),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(commentCreate).not.toHaveBeenCalled();
  });

  it('returns 404 when creating on an unknown series', async () => {
    seriesFindUnique.mockResolvedValue(null);

    await expect(
      service.create(2, 999999, 'Hello', false),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(assertAllowed).not.toHaveBeenCalled();
  });

  it('lists the current user comments with series info', async () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    commentFindMany.mockResolvedValue([
      {
        id: 10,
        body: 'My comment',
        isSpoiler: false,
        isHidden: false,
        createdAt,
        updatedAt: createdAt,
        series: {
          tmdbId: 1396,
          title: 'Breaking Bad',
          originalTitle: 'Breaking Bad',
          posterPath: '/poster.jpg',
        },
      },
    ]);
    commentCount.mockResolvedValue(1);

    const result = await service.listMine(2, { page: 1, limit: 20 });

    expect(commentFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 2 },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: 0,
        take: 20,
      }),
    );
    expect(result.items[0]).toMatchObject({
      id: 10,
      body: 'My comment',
      series: { tmdbId: 1396 },
    });
    expect(result.total).toBe(1);
  });

  it('updates an owned comment and re-runs the spam filter', async () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const updatedAt = new Date('2026-02-01T00:00:00.000Z');
    commentFindUnique.mockResolvedValue({ userId: 2, isSpoiler: false });
    commentUpdate.mockResolvedValue({
      id: 10,
      body: 'Edited text',
      isSpoiler: true,
      createdAt,
      updatedAt,
      user: { id: 2, name: 'Reader' },
    });

    const result = await service.update(2, 10, 'Edited text', true);

    expect(assertClean).toHaveBeenCalledWith('Edited text');
    expect(commentUpdate).toHaveBeenCalledWith({
      where: { id: 10 },
      data: { body: 'Edited text', isSpoiler: true },
      select: expect.any(Object),
    });
    expect(result).toMatchObject({
      id: 10,
      body: 'Edited text',
      isSpoiler: true,
      updatedAt,
    });
  });

  it('forbids editing another user comment', async () => {
    commentFindUnique.mockResolvedValue({ userId: 1, isSpoiler: false });

    await expect(
      service.update(2, 10, 'Edited text', false),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(assertClean).not.toHaveBeenCalled();
    expect(commentUpdate).not.toHaveBeenCalled();
  });

  it('rejects a blocked edit with a clear error', async () => {
    commentFindUnique.mockResolvedValue({ userId: 2, isSpoiler: false });
    assertClean.mockImplementation(() => {
      throw new BadRequestException(
        'This comment contains content that is not allowed.',
      );
    });

    await expect(
      service.update(2, 10, 'free crypto', false),
    ).rejects.toMatchObject({
      message: 'This comment contains content that is not allowed.',
    });
    expect(commentUpdate).not.toHaveBeenCalled();
  });

  it('returns 404 when editing an unknown comment', async () => {
    commentFindUnique.mockResolvedValue(null);

    await expect(
      service.update(2, 999, 'Edited', false),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lists only visible comments newest first with clamped pagination', async () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    commentFindMany.mockResolvedValue([
      {
        id: 10,
        body: 'Hello',
        isSpoiler: true,
        createdAt,
        user: { id: 2, name: 'Reader' },
      },
    ]);
    commentCount.mockResolvedValue(1);

    const result = await service.list(1396, { page: 2, limit: 100 });

    expect(commentFindMany).toHaveBeenCalledWith({
      where: { seriesId: 1, isHidden: false },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: 50,
      take: 50,
      select: expect.any(Object),
    });
    expect(commentCount).toHaveBeenCalledWith({
      where: { seriesId: 1, isHidden: false },
    });
    expect(result).toMatchObject({
      total: 1,
      page: 2,
      limit: 50,
      totalPages: 1,
    });
    expect(result.items[0]).toMatchObject({
      isSpoiler: true,
      likes: 0,
      dislikes: 0,
    });
  });

  it('returns like and dislike counts for listed comments', async () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    commentFindMany.mockResolvedValue([
      {
        id: 10,
        body: 'Hello',
        isSpoiler: false,
        createdAt,
        user: { id: 2, name: 'Reader' },
      },
    ]);
    commentCount.mockResolvedValue(1);
    commentVoteGroupBy.mockResolvedValue([
      { commentId: 10, value: 'LIKE', _count: { _all: 2 } },
      { commentId: 10, value: 'DISLIKE', _count: { _all: 1 } },
    ]);

    const result = await service.list(1396, {});

    expect(commentVoteGroupBy).toHaveBeenCalledWith({
      by: ['commentId', 'value'],
      where: { commentId: { in: [10] } },
      _count: { _all: true },
    });
    expect(result.items[0]).toMatchObject({ likes: 2, dislikes: 1 });
  });

  it('deduplicates a report and hides the comment at three reports', async () => {
    commentFindUnique.mockResolvedValue({ id: 10, isHidden: false });
    commentReportCount.mockResolvedValue(3);

    const result = await service.report(2, 10);

    expect(commentReportCreate).toHaveBeenCalledWith({
      data: { userId: 2, commentId: 10 },
    });
    expect(commentUpdate).toHaveBeenCalledWith({
      where: { id: 10 },
      data: { isHidden: true },
    });
    expect(result).toEqual({ reports: 3, isHidden: true });
  });

  it('does not re-hide an already hidden comment on report', async () => {
    commentFindUnique.mockResolvedValue({ id: 10, isHidden: true });
    commentReportCount.mockResolvedValue(4);

    const result = await service.report(2, 10);

    expect(commentUpdate).not.toHaveBeenCalled();
    expect(result).toEqual({ reports: 4, isHidden: true });
  });

  it('returns 404 when reporting an unknown comment', async () => {
    commentFindUnique.mockResolvedValue(null);

    await expect(service.report(2, 999)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lists comments for admin with reported and hidden first', async () => {
    const newer = new Date('2026-01-02T00:00:00.000Z');
    const older = new Date('2026-01-01T00:00:00.000Z');
    commentFindMany.mockResolvedValue([
      {
        id: 1,
        body: 'New plain',
        isSpoiler: false,
        isHidden: false,
        createdAt: newer,
        user: { id: 2, name: 'Reader' },
        _count: { reports: 0 },
        series: {
          tmdbId: 1396,
          title: 'Breaking Bad',
          originalTitle: 'Breaking Bad',
          posterPath: '/poster.jpg',
        },
      },
      {
        id: 2,
        body: 'Reported',
        isSpoiler: false,
        isHidden: false,
        createdAt: older,
        user: { id: 3, name: 'Other' },
        _count: { reports: 2 },
        series: {
          tmdbId: 1396,
          title: 'Breaking Bad',
          originalTitle: 'Breaking Bad',
          posterPath: '/poster.jpg',
        },
      },
    ]);
    commentCount
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);
    commentGroupBy.mockResolvedValue([{ seriesId: 1, _count: { _all: 2 } }]);
    seriesFindMany.mockResolvedValue([{ tmdbId: 1396, title: 'Breaking Bad' }]);

    const result = await service.listForAdmin({ filter: 'all' });

    expect(result.items.map((item) => item.id)).toEqual([2, 1]);
    expect(result.counts).toEqual({ all: 2, reported: 1, hidden: 0 });
    expect(result.seriesOptions).toEqual([
      { tmdbId: 1396, title: 'Breaking Bad' },
    ]);
  });

  it('hides and unhides a comment', async () => {
    commentFindUnique.mockResolvedValue({ id: 10 });

    await expect(service.setHidden(10, true)).resolves.toEqual({
      success: true,
      isHidden: true,
    });
    expect(commentUpdate).toHaveBeenCalledWith({
      where: { id: 10 },
      data: { isHidden: true },
    });
  });

  it('removes the vote when the same value is sent again', async () => {
    commentFindUnique.mockResolvedValue({ id: 10 });
    commentVoteFindUnique.mockResolvedValue({ value: 'LIKE' });
    commentVoteDelete.mockResolvedValue({});

    const result = await service.vote(2, 10, 'LIKE');

    expect(commentVoteDelete).toHaveBeenCalledWith({
      where: { userId_commentId: { userId: 2, commentId: 10 } },
    });
    expect(commentVoteCreate).not.toHaveBeenCalled();
    expect(commentVoteUpdate).not.toHaveBeenCalled();
    expect(result).toEqual({ likes: 0, dislikes: 0, myVote: null });
  });

  it('forbids voting on your own comment', async () => {
    commentFindUnique.mockResolvedValue({ id: 10, userId: 2 });
    commentVoteFindUnique.mockResolvedValue(null);

    await expect(service.vote(2, 10, 'LIKE')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(commentVoteCreate).not.toHaveBeenCalled();
    expect(commentVoteUpdate).not.toHaveBeenCalled();
  });

  it('allows removing a pre-existing self-vote', async () => {
    commentFindUnique.mockResolvedValue({ id: 10, userId: 2 });
    commentVoteFindUnique.mockResolvedValue({ value: 'LIKE' });
    commentVoteDelete.mockResolvedValue({});

    const result = await service.vote(2, 10, 'LIKE');

    expect(commentVoteDelete).toHaveBeenCalledWith({
      where: { userId_commentId: { userId: 2, commentId: 10 } },
    });
    expect(result).toEqual({ likes: 0, dislikes: 0, myVote: null });
  });

  it('forbids deleting another user comment', async () => {
    commentFindUnique.mockResolvedValue({ userId: 1 });
    userFindUnique.mockResolvedValue({ role: 'USER' });

    await expect(service.remove(2, 10)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(commentDelete).not.toHaveBeenCalled();
  });

  it('allows an admin to delete another user comment', async () => {
    commentFindUnique.mockResolvedValue({ userId: 1 });
    userFindUnique.mockResolvedValue({ role: 'ADMIN' });

    const result = await service.remove(2, 10);

    expect(commentDelete).toHaveBeenCalledWith({ where: { id: 10 } });
    expect(result).toEqual({ success: true });
  });

  it('allows the owner to delete their own comment', async () => {
    commentFindUnique.mockResolvedValue({ userId: 2 });

    const result = await service.remove(2, 10);

    expect(userFindUnique).not.toHaveBeenCalled();
    expect(commentDelete).toHaveBeenCalledWith({ where: { id: 10 } });
    expect(result).toEqual({ success: true });
  });

  it('returns 404 when deleting an unknown comment', async () => {
    commentFindUnique.mockResolvedValue(null);

    await expect(service.remove(2, 10)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
