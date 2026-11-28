import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { SeriesService } from './series.service';

describe('SeriesService', () => {
  const findMany = vi.fn();
  const count = vi.fn();
  const transaction = vi.fn();
  const genreFindMany = vi.fn();
  const networkFindMany = vi.fn();

  const prisma = {
    $transaction: transaction,
    series: {
      findMany,
      count,
    },
    genre: {
      findMany: genreFindMany,
    },
    network: {
      findMany: networkFindMany,
    },
  } as unknown as PrismaService;

  const service = new SeriesService(prisma);

  it('maps filters, pagination, and clamps limit to 50', async () => {
    findMany.mockResolvedValue([]);
    count.mockResolvedValue(0);
    transaction.mockImplementation(async (operations: unknown[]) =>
      Promise.all(operations),
    );

    const result = await service.list({
      page: 3,
      limit: 100,
      sort: 'rating',
      genre: ['drama'],
      minRating: 8,
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 100,
        take: 50,
        orderBy: [
          { voteAverage: 'desc' },
          { voteCount: 'desc' },
          { id: 'asc' },
        ],
        where: expect.objectContaining({
          status: 'ENDED',
          voteAverage: { gte: 8 },
          genres: { some: { slug: { in: ['drama'] } } },
        }),
      }),
    );
    expect(count).toHaveBeenCalledWith({
      where: expect.objectContaining({ status: 'ENDED' }),
    });
    expect(result).toEqual({
      items: [],
      total: 0,
      page: 3,
      limit: 50,
      totalPages: 0,
    });
  });

  it('uses page 1 and limit 20 by default', async () => {
    findMany.mockResolvedValue([{ id: 1 }]);
    count.mockResolvedValue(1);
    transaction.mockImplementation(async (operations: unknown[]) =>
      Promise.all(operations),
    );

    const result = await service.list({});

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 0,
        take: 20,
        orderBy: [
          { voteCount: 'desc' },
          { voteAverage: 'desc' },
          { id: 'asc' },
        ],
      }),
    );
    expect(result).toMatchObject({
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
    });
  });

  it('queries only genres and networks attached to ended series', async () => {
    genreFindMany.mockResolvedValue([]);
    networkFindMany.mockResolvedValue([]);

    await service.listGenres();
    await service.listNetworks();

    expect(genreFindMany).toHaveBeenCalledWith({
      where: { series: { some: { status: 'ENDED' } } },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, slug: true },
    });
    expect(networkFindMany).toHaveBeenCalledWith({
      where: { series: { some: { status: 'ENDED' } } },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        logoPath: true,
      },
    });
  });
});
