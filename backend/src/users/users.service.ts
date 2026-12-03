import { Injectable, NotFoundException } from '@nestjs/common';
import type { User } from '../generated/prisma/client';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import type {
  ContributionFamily,
  ContributionFamilyKey,
  ContributionTier,
  ContributionsResponse,
  UserProfile,
} from './users.types';

const USER_PROFILE_SELECT = {
  id: true,
  email: true,
  name: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

interface TierRule {
  tier: ContributionTier;
  at: number;
}

const COMMENT_TIERS: TierRule[] = [
  { tier: 'Bronze', at: 1 },
  { tier: 'Silver', at: 10 },
  { tier: 'Gold', at: 50 },
  { tier: 'Platinum', at: 200 },
];

const SCORE_TIERS: TierRule[] = [
  { tier: 'Bronze', at: 1 },
  { tier: 'Silver', at: 10 },
  { tier: 'Gold', at: 50 },
  { tier: 'Platinum', at: 200 },
];

const PARTICIPATION_TIERS: TierRule[] = [
  { tier: 'Bronze', at: 1 },
  { tier: 'Silver', at: 10 },
  { tier: 'Gold', at: 25 },
  { tier: 'Platinum', at: 50 },
];

function buildFamily(
  key: ContributionFamilyKey,
  count: number,
  tiers: TierRule[],
): ContributionFamily {
  let tier: ContributionTier | null = null;
  let nextAt: number | null = null;

  for (const rule of tiers) {
    if (count >= rule.at) {
      tier = rule.tier;
    } else {
      nextAt = rule.at;
      break;
    }
  }

  return {
    key,
    count,
    tier,
    nextAt,
    remaining: nextAt === null ? null : Math.max(0, nextAt - count),
  };
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findForAuth(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async create(data: {
    email: string;
    passwordHash: string | null;
    name: string;
  }): Promise<UserProfile> {
    return this.prisma.user.create({
      data,
      select: USER_PROFILE_SELECT,
    });
  }

  async getProfile(userId: number): Promise<UserProfile> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: USER_PROFILE_SELECT,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async updateName(userId: number, name: string): Promise<UserProfile> {
    return this.prisma.user.update({
      where: { id: userId },
      data: { name },
      select: USER_PROFILE_SELECT,
    });
  }

  async getContributions(userId: number): Promise<ContributionsResponse> {
    const [comments, scores, shares] = await Promise.all([
      this.prisma.comment.count({ where: { userId } }),
      this.prisma.seriesVerdict.count({ where: { userId } }),
      this.prisma.shareEvent.count({ where: { userId } }),
    ]);

    return {
      families: [
        buildFamily('comments', comments, COMMENT_TIERS),
        buildFamily('scores', scores, SCORE_TIERS),
        buildFamily('puzzles', 0, PARTICIPATION_TIERS),
        buildFamily('shares', shares, PARTICIPATION_TIERS),
      ],
    };
  }
}
