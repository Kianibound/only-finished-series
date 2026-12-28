import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { SeriesService } from './series.service';
import type { SeriesDetail } from './series.types';

describe('SeriesService', () => {
  const findMany = vi.fn();
  const findUnique = vi.fn();
  const findFirst = vi.fn();
  const count = vi.fn();
  const transaction = vi.fn();
  const genreFindMany = vi.fn();
  const networkFindMany = vi.fn();

  const prisma = {
    $transaction: transaction,
    series: {
      findMany,
      findUnique,
      findFirst,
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
        // Card DTOs must always carry worthScore (number|null, never
        // absent) — the frontend badge crashed when it was undefined.
        select: expect.objectContaining({ worthScore: true }),
        orderBy: [
          { worthScore: { sort: 'desc', nulls: 'last' } },
          { voteCount: 'desc' },
          { id: 'asc' },
        ],
        where: expect.objectContaining({
          status: { in: ['ENDED', 'CANCELED'] },
          worthScore: { gte: 8 },
          genres: { some: { slug: { in: ['drama'] } } },
        }),
      }),
    );
    expect(count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        status: { in: ['ENDED', 'CANCELED'] },
      }),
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
          { worthScore: { sort: 'desc', nulls: 'last' } },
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

  it('returns full series detail by tmdbId without the internal id', async () => {
    const detail: Omit<SeriesDetail, 'trailer'> = {
      tmdbId: 1396,
      title: 'Breaking Bad',
      originalTitle: 'Breaking Bad',
      persianTitle: null,
      overview: 'A chemistry teacher turns to crime.',
      overviewFa: null,
      type: 'SERIES',
      status: 'ENDED',
      firstAirYear: 2008,
      lastAirYear: 2013,
      seasonCount: 5,
      episodeCount: 62,
      voteAverage: 8.9,
      voteCount: 14000,
      worthScore: 9.3,
      episodeRatings: [
        { seasonNumber: 1, episodeNumber: 1, rating: 8.1, votes: 1000 },
      ],
      posterPath: '/poster.jpg',
      backdropPath: '/backdrop.jpg',
      genres: [{ name: 'Crime', slug: 'crime' }],
      networks: [{ name: 'AMC', slug: 'amc', logoPath: '/amc.png' }],
      seasons: [
        {
          seasonNumber: 1,
          episodeCount: 7,
          airDate: new Date('2008-01-20T00:00:00.000Z'),
          posterPath: '/season-1.jpg',
        },
      ],
      credits: [
        {
          name: 'Creator Person',
          character: null,
          role: 'CREATOR',
          profilePath: null,
          order: null,
        },
        {
          name: 'Walter White',
          character: 'Walter White',
          role: 'CAST',
          profilePath: '/walter.jpg',
          order: 1,
        },
        {
          name: 'Vince Gilligan',
          character: null,
          role: 'DIRECTOR',
          profilePath: '/vince.jpg',
          order: null,
        },
        {
          name: 'Walter White Zero',
          character: 'Walter White',
          role: 'CAST',
          profilePath: '/walter-zero.jpg',
          order: 0,
        },
      ],
    };
    findUnique.mockResolvedValue({
      ...detail,
      trailerSite: 'YouTube',
      trailerKey: 'trailer-key',
    });

    const result = await service.findByTmdbId(1396);

    expect(result.credits.map((credit) => credit.role)).toEqual([
      'CAST',
      'CAST',
      'DIRECTOR',
      'CREATOR',
    ]);
    expect(result.credits.map((credit) => credit.name)).toEqual([
      'Walter White Zero',
      'Walter White',
      'Vince Gilligan',
      'Creator Person',
    ]);
    expect(result).toEqual({
      ...detail,
      credits: result.credits,
      trailer: { site: 'YouTube', key: 'trailer-key' },
    });
    expect(findUnique).toHaveBeenCalledWith({
      where: { tmdbId: 1396 },
      select: expect.objectContaining({
        genres: expect.any(Object),
        networks: expect.any(Object),
        seasons: expect.any(Object),
      }),
    });
    const select = findUnique.mock.calls[0]?.[0]?.select;
    expect(select).not.toHaveProperty('id');
  });

  it('throws 404 when the tmdbId does not exist', async () => {
    findUnique.mockResolvedValue(null);

    await expect(service.findByTmdbId(999999)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('returns a null trailer when the series has none', async () => {
    findUnique.mockResolvedValue({
      tmdbId: 1396,
      trailerSite: null,
      trailerKey: null,
      credits: [],
    });

    const result = await service.findByTmdbId(1396);

    expect(result.trailer).toBeNull();
  });

  it('returns a random series using the supplied filters', async () => {
    count.mockResolvedValue(10);
    findFirst.mockResolvedValue({
      tmdbId: 1396,
      title: 'Breaking Bad',
      originalTitle: 'Breaking Bad',
    });
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const result = await service.findRandom({
      genre: 'drama',
      type: 'SERIES',
      minRating: 8,
    });

    expect(count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        status: { in: ['ENDED', 'CANCELED'] },
        type: 'SERIES',
        worthScore: { gte: 8 },
        genres: { some: { slug: { in: ['drama'] } } },
      }),
    });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { in: ['ENDED', 'CANCELED'] },
          type: 'SERIES',
          worthScore: { gte: 8 },
          genres: { some: { slug: { in: ['drama'] } } },
        }),
        orderBy: { id: 'asc' },
        skip: 5,
        take: 1,
      }),
    );
    expect(result).toMatchObject({ tmdbId: 1396 });
    random.mockRestore();
  });

  it('returns 404 when no series match the random filters', async () => {
    findFirst.mockClear();
    count.mockResolvedValue(0);

    await expect(
      service.findRandom({ genre: 'does-not-exist' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('queries only genres and networks attached to ended or canceled series', async () => {
    genreFindMany.mockResolvedValue([]);
    networkFindMany.mockResolvedValue([]);

    await service.listGenres();
    await service.listNetworks();

    expect(genreFindMany).toHaveBeenCalledWith({
      where: {
        series: {
          some: { hidden: false, status: { in: ['ENDED', 'CANCELED'] } },
        },
      },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, slug: true },
    });
    expect(networkFindMany).toHaveBeenCalledWith({
      where: {
        series: {
          some: { hidden: false, status: { in: ['ENDED', 'CANCELED'] } },
        },
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        logoPath: true,
      },
    });
  });

  describe('findSimilarByTmdbId', () => {
    it('orders by genre overlap, then rating, then vote count', async () => {
      findUnique.mockResolvedValue({
        id: 10,
        genres: [
          { id: 1, name: 'Drama', slug: 'drama' },
          { id: 2, name: 'Crime', slug: 'crime' },
        ],
      });
      findMany.mockResolvedValue([
        {
          tmdbId: 101,
          genres: [{ id: 1, name: 'Drama', slug: 'drama' }],
          voteAverage: 9.5,
          worthScore: 9.5,
          voteCount: 100,
        },
        {
          tmdbId: 102,
          genres: [
            { id: 1, name: 'Drama', slug: 'drama' },
            { id: 2, name: 'Crime', slug: 'crime' },
          ],
          voteAverage: 7,
          worthScore: 7,
          voteCount: 50,
        },
        {
          tmdbId: 103,
          genres: [
            { id: 1, name: 'Drama', slug: 'drama' },
            { id: 2, name: 'Crime', slug: 'crime' },
          ],
          voteAverage: 8,
          worthScore: 8,
          voteCount: 10,
        },
        {
          tmdbId: 104,
          genres: [{ id: 2, name: 'Crime', slug: 'crime' }],
          voteAverage: 8.5,
          worthScore: 8.5,
          voteCount: 10,
        },
        {
          tmdbId: 105,
          genres: [{ id: 2, name: 'Crime', slug: 'crime' }],
          voteAverage: 8.5,
          worthScore: 8.5,
          voteCount: 30,
        },
      ]);

      const result = await service.findSimilarByTmdbId(1396);

      expect(result.map((series) => series.tmdbId)).toEqual([
        103, 102, 101, 105, 104,
      ]);
      expect(result[0].genres).toEqual([
        { name: 'Drama', slug: 'drama' },
        { name: 'Crime', slug: 'crime' },
      ]);
    });

    it('excludes the series itself from the candidate query', async () => {
      findUnique.mockResolvedValue({
        id: 10,
        genres: [{ id: 1, name: 'Drama', slug: 'drama' }],
      });
      findMany.mockResolvedValue([]);

      await service.findSimilarByTmdbId(1396);

      expect(findMany).toHaveBeenCalledWith({
        where: {
          id: { not: 10 },
          hidden: false,
          genres: {
            some: {
              id: { in: [1] },
            },
          },
        },
        select: expect.objectContaining({
          genres: {
            select: { id: true, name: true, slug: true },
            orderBy: { name: 'asc' },
          },
        }),
      });
    });

    it('caps the result at 10 series', async () => {
      findUnique.mockResolvedValue({
        id: 10,
        genres: [{ id: 1, name: 'Drama', slug: 'drama' }],
      });
      findMany.mockResolvedValue(
        Array.from({ length: 12 }, (_, index) => ({
          tmdbId: 200 + index,
          genres: [{ id: 1, name: 'Drama', slug: 'drama' }],
          voteAverage: 9 - index * 0.1,
          worthScore: 9 - index * 0.1,
          voteCount: 100 - index,
        })),
      );

      const result = await service.findSimilarByTmdbId(1396);

      expect(result).toHaveLength(10);
      expect(result.map((series) => series.tmdbId)).toEqual(
        Array.from({ length: 10 }, (_, index) => 200 + index),
      );
    });

    it('returns an empty list when the series has no genres', async () => {
      findUnique.mockResolvedValue({
        id: 10,
        genres: [],
      });
      findMany.mockClear();

      const result = await service.findSimilarByTmdbId(1396);

      expect(result).toEqual([]);
      expect(findMany).not.toHaveBeenCalled();
    });

    it('throws 404 when the tmdbId does not exist', async () => {
      findUnique.mockResolvedValue(null);

      await expect(service.findSimilarByTmdbId(999999)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
