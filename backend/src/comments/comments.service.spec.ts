import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { CommentRateLimiter } from './comment-rate-limiter';
import { CommentsService } from './comments.service';

describe('CommentsService', () => {
  const seriesFindUnique = vi.fn();
  const commentFindUnique = vi.fn();
  const commentCreate = vi.fn();
  const commentFindMany = vi.fn();
  const commentCount = vi.fn();
  const commentDelete = vi.fn();
  const userFindUnique = vi.fn();
  const transaction = vi.fn(async (operations: unknown[]) =>
    Promise.all(operations),
  );
  const assertAllowed = vi.fn();

  const prisma = {
    $transaction: transaction,
    series: {
      findUnique: seriesFindUnique,
    },
    comment: {
      findUnique: commentFindUnique,
      create: commentCreate,
      findMany: commentFindMany,
      count: commentCount,
      delete: commentDelete,
    },
    user: {
      findUnique: userFindUnique,
    },
  } as unknown as PrismaService;

  const rateLimiter = { assertAllowed } as unknown as CommentRateLimiter;
  const service = new CommentsService(prisma, rateLimiter);

  beforeEach(() => {
    vi.clearAllMocks();
    seriesFindUnique.mockResolvedValue({ id: 1 });
    assertAllowed.mockReturnValue(undefined);
    commentDelete.mockResolvedValue({});
  });

  it('creates a comment after checking the series and rate limit', async () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    commentCreate.mockResolvedValue({
      id: 10,
      body: 'Hello',
      isSpoiler: false,
      createdAt,
      user: { id: 2, name: 'Reader' },
    });

    const result = await service.create(2, 1396, 'Hello', false);

    expect(assertAllowed).toHaveBeenCalledWith(2);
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

    expect(commentCreate).toHaveBeenCalledWith({
      data: { userId: 2, seriesId: 1, body: 'Spoilers', isSpoiler: true },
      select: expect.any(Object),
    });
    expect(result).toMatchObject({ id: 11, isSpoiler: true });
  });

  it('returns 404 when creating on an unknown series', async () => {
    seriesFindUnique.mockResolvedValue(null);

    await expect(
      service.create(2, 999999, 'Hello', false),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(assertAllowed).not.toHaveBeenCalled();
  });

  it('lists comments newest first with clamped pagination', async () => {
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
      where: { seriesId: 1 },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: 50,
      take: 50,
      select: expect.any(Object),
    });
    expect(commentCount).toHaveBeenCalledWith({
      where: { seriesId: 1 },
    });
    expect(result).toMatchObject({
      total: 1,
      page: 2,
      limit: 50,
      totalPages: 1,
    });
    expect(result.items[0]).toMatchObject({ isSpoiler: true });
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
