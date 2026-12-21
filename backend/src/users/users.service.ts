import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import type { User } from '../generated/prisma/client';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import {
  ANONYMOUS_AVATAR,
  isStarterAvatar,
  MAX_AVATAR_BYTES,
  randomStarterAvatar,
} from './avatar.constants';
import type {
  ContributionFamily,
  ContributionFamilyKey,
  ContributionTier,
  ContributionsResponse,
  UserProfile,
  UserProfileWithAvatar,
} from './users.types';

const USER_PROFILE_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  createdAt: true,
  avatarSource: true,
  avatarStarter: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

interface ProfileRow extends UserProfile {
  avatarSource: string;
  avatarStarter: string | null;
  updatedAt: Date;
}

export interface UploadedAvatarFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname: string;
}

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

function uploadRoot(): string {
  return process.env.UPLOAD_DIR?.trim() || join(process.cwd(), 'uploads');
}

function webBaseUrl(): string {
  return (process.env.WEB_BASE_URL?.trim() || 'http://localhost:3001').replace(
    /\/+$/,
    '',
  );
}

function avatarFilePath(userId: number): string {
  return join(uploadRoot(), 'avatars', String(userId));
}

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
      data: {
        ...data,
        avatarSource: 'starter',
        avatarStarter: randomStarterAvatar(),
      },
      select: USER_PROFILE_SELECT,
    });
  }

  async getProfile(userId: number): Promise<UserProfileWithAvatar> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: USER_PROFILE_SELECT,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const profile = await this.withAvatar(user);
    const adminSecret = process.env.ADMIN_PATH_SECRET?.trim();

    if (profile.role === 'ADMIN' && adminSecret) {
      return { ...profile, adminPanelPath: `/${adminSecret}/comments` };
    }

    return profile;
  }

  async updateName(
    userId: number,
    name: string,
  ): Promise<UserProfileWithAvatar> {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { name },
      select: USER_PROFILE_SELECT,
    });

    return this.withAvatar(user);
  }

  async setAvatar(
    userId: number,
    source: 'starter' | 'provider',
    starter?: string,
  ): Promise<UserProfileWithAvatar> {
    if (source === 'starter') {
      if (!starter || !isStarterAvatar(starter)) {
        throw new BadRequestException('Unknown starter avatar');
      }

      await this.prisma.user.update({
        where: { id: userId },
        data: { avatarSource: 'starter', avatarStarter: starter },
      });
    } else {
      const providerPhoto = await this.findProviderPhoto(userId);

      if (!providerPhoto) {
        throw new BadRequestException('No provider photo available');
      }

      await this.prisma.user.update({
        where: { id: userId },
        data: { avatarSource: 'provider' },
      });
    }

    return this.getProfile(userId);
  }

  async uploadAvatar(
    userId: number,
    file: UploadedAvatarFile | undefined,
  ): Promise<UserProfileWithAvatar> {
    if (!file || file.size === 0) {
      throw new BadRequestException('No image uploaded');
    }

    if (file.size > MAX_AVATAR_BYTES) {
      throw new BadRequestException('Image is too large');
    }

    // Never trust the declared mimetype: read the real format from
    // the file bytes, then re-encode. Re-encoding also strips EXIF
    // (including GPS location) and any appended non-image payload.
    const { buffer, mime } = await this.reencodeAvatar(file.buffer);

    const directory = join(uploadRoot(), 'avatars');
    await mkdir(directory, { recursive: true });
    await writeFile(avatarFilePath(userId), buffer);

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        avatarSource: 'upload',
        avatarUploadMime: mime,
      },
    });

    return this.getProfile(userId);
  }

  private async reencodeAvatar(
    input: Buffer,
  ): Promise<{ buffer: Buffer; mime: string }> {
    // ~25 megapixels is far beyond any avatar need and bounds the
    // memory a decompression-bomb image can force us to allocate.
    const image = sharp(input, { limitInputPixels: 25_000_000 });

    let format: string | undefined;
    try {
      format = (await image.metadata()).format;
    } catch {
      throw new BadRequestException('Unsupported image type');
    }

    try {
      // rotate() applies EXIF orientation before metadata is dropped.
      const pipeline = image.rotate();

      switch (format) {
        case 'png':
          return { buffer: await pipeline.png().toBuffer(), mime: 'image/png' };
        case 'jpeg':
          return {
            buffer: await pipeline.jpeg({ quality: 90 }).toBuffer(),
            mime: 'image/jpeg',
          };
        case 'webp':
          return {
            buffer: await pipeline.webp({ quality: 90 }).toBuffer(),
            mime: 'image/webp',
          };
        default:
          throw new BadRequestException('Unsupported image type');
      }
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      throw new BadRequestException('Unsupported image type');
    }
  }

  async resolveAvatar(
    userId: number,
  ): Promise<{ redirectUrl: string } | { buffer: Buffer; mime: string }> {
    const anonymousUrl = `${webBaseUrl()}/avatars/${ANONYMOUS_AVATAR}`;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        avatarSource: true,
        avatarStarter: true,
        avatarUploadMime: true,
      },
    });

    if (!user) {
      return { redirectUrl: anonymousUrl };
    }

    if (user.avatarSource === 'upload') {
      try {
        return {
          buffer: await readFile(avatarFilePath(userId)),
          mime: user.avatarUploadMime ?? 'application/octet-stream',
        };
      } catch {
        return { redirectUrl: anonymousUrl };
      }
    }

    if (
      user.avatarSource === 'starter' &&
      user.avatarStarter &&
      isStarterAvatar(user.avatarStarter)
    ) {
      return {
        redirectUrl: `${webBaseUrl()}/avatars/${user.avatarStarter}`,
      };
    }

    if (user.avatarSource === 'provider') {
      const providerPhoto = await this.findProviderPhoto(userId);

      if (providerPhoto) {
        return { redirectUrl: providerPhoto };
      }
    }

    return { redirectUrl: anonymousUrl };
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

  private async findProviderPhoto(userId: number): Promise<string | null> {
    const account = await this.prisma.oAuthAccount.findFirst({
      where: { userId, photoUrl: { not: null } },
      orderBy: { id: 'desc' },
      select: { photoUrl: true },
    });

    return account?.photoUrl ?? null;
  }

  private async withAvatar(user: ProfileRow): Promise<UserProfileWithAvatar> {
    const providerUrl = await this.findProviderPhoto(user.id);

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt,
      avatar: {
        source: user.avatarSource,
        starter: user.avatarStarter,
        providerUrl,
        version: user.updatedAt.toISOString(),
      },
    };
  }
}
