import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { UsersService } from './users.service';

describe('UsersService contributions', () => {
  const commentCount = vi.fn();
  const verdictCount = vi.fn();
  const shareCount = vi.fn();

  const prisma = {
    comment: { count: commentCount },
    seriesVerdict: { count: verdictCount },
    shareEvent: { count: shareCount },
  } as unknown as PrismaService;

  const service = new UsersService(prisma);

  beforeEach(() => {
    vi.clearAllMocks();
    commentCount.mockResolvedValue(0);
    verdictCount.mockResolvedValue(0);
    shareCount.mockResolvedValue(0);
  });

  it('returns all four families locked for a brand-new account', async () => {
    const result = await service.getContributions(7);

    expect(result.families).toEqual([
      { key: 'comments', count: 0, tier: null, nextAt: 1, remaining: 1 },
      { key: 'scores', count: 0, tier: null, nextAt: 1, remaining: 1 },
      { key: 'puzzles', count: 0, tier: null, nextAt: 1, remaining: 1 },
      { key: 'shares', count: 0, tier: null, nextAt: 1, remaining: 1 },
    ]);
  });

  it('computes comment tiers and next progress', async () => {
    commentCount.mockResolvedValue(47);

    const result = await service.getContributions(7);
    const comments = result.families.find(
      (family) => family.key === 'comments',
    );

    expect(comments).toEqual({
      key: 'comments',
      count: 47,
      tier: 'Silver',
      nextAt: 50,
      remaining: 3,
    });
  });

  it('caps at Platinum with no next tier', async () => {
    commentCount.mockResolvedValue(250);
    verdictCount.mockResolvedValue(200);

    const result = await service.getContributions(7);

    expect(result.families[0]).toMatchObject({
      key: 'comments',
      tier: 'Platinum',
      nextAt: null,
      remaining: null,
    });
    expect(result.families[1]).toMatchObject({
      key: 'scores',
      tier: 'Platinum',
      nextAt: null,
      remaining: null,
    });
  });

  it('uses participation thresholds for shares and keeps puzzles locked', async () => {
    shareCount.mockResolvedValue(6);
    verdictCount.mockResolvedValue(10);

    const result = await service.getContributions(7);

    expect(result.families[1]).toMatchObject({
      key: 'scores',
      count: 10,
      tier: 'Silver',
      nextAt: 50,
      remaining: 40,
    });
    expect(result.families[2]).toMatchObject({
      key: 'puzzles',
      count: 0,
      tier: null,
      nextAt: 1,
    });
    expect(result.families[3]).toMatchObject({
      key: 'shares',
      count: 6,
      tier: 'Bronze',
      nextAt: 10,
      remaining: 4,
    });
  });
});
