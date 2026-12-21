import { BadRequestException } from '@nestjs/common';
import { readFile, writeFile } from 'node:fs/promises';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import type { PrismaService } from '../database/prisma.service';
import { UsersService } from './users.service';

vi.mock('node:fs/promises', () => ({
  mkdir: vi.fn(),
  writeFile: vi.fn(),
  readFile: vi.fn(),
}));

const baseUser = {
  id: 7,
  email: 'reader@example.com',
  name: 'Reader',
  role: 'USER' as const,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  avatarSource: 'starter',
  avatarStarter: 'dark-raincoat.webp',
  updatedAt: new Date('2026-01-02T00:00:00.000Z'),
};

describe('UsersService', () => {
  const userFindUnique = vi.fn();
  const userUpdate = vi.fn();
  const oauthFindFirst = vi.fn();
  const commentCount = vi.fn();
  const verdictCount = vi.fn();
  const shareCount = vi.fn();

  const prisma = {
    user: { findUnique: userFindUnique, update: userUpdate },
    oAuthAccount: { findFirst: oauthFindFirst },
    comment: { count: commentCount },
    seriesVerdict: { count: verdictCount },
    shareEvent: { count: shareCount },
  } as unknown as PrismaService;

  const service = new UsersService(prisma);

  beforeEach(() => {
    vi.clearAllMocks();
    userFindUnique.mockResolvedValue(baseUser);
    userUpdate.mockResolvedValue(baseUser);
    oauthFindFirst.mockResolvedValue(null);
    commentCount.mockResolvedValue(0);
    verdictCount.mockResolvedValue(0);
    shareCount.mockResolvedValue(0);
    vi.mocked(writeFile).mockResolvedValue(undefined);
    vi.mocked(readFile).mockRejectedValue(new Error('missing'));
  });

  it('adds the avatar payload to the profile', async () => {
    oauthFindFirst.mockResolvedValue({
      photoUrl: 'https://provider.example/photo.jpg',
    });

    const result = await service.getProfile(7);

    expect(result.avatar).toEqual({
      source: 'starter',
      starter: 'dark-raincoat.webp',
      providerUrl: 'https://provider.example/photo.jpg',
      version: baseUser.updatedAt.toISOString(),
    });
  });

  it('rejects an unknown starter avatar', async () => {
    await expect(
      service.setAvatar(7, 'starter', 'not-a-real-avatar.webp'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(userUpdate).not.toHaveBeenCalled();
  });

  it('saves a known starter avatar', async () => {
    const result = await service.setAvatar(
      7,
      'starter',
      'friends-guitarist.webp',
    );

    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: 7 },
      data: {
        avatarSource: 'starter',
        avatarStarter: 'friends-guitarist.webp',
      },
    });
    expect(result.id).toBe(7);
  });

  it('rejects provider avatars when no provider photo exists', async () => {
    await expect(service.setAvatar(7, 'provider')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(userUpdate).not.toHaveBeenCalled();
  });

  it('accepts provider avatars when a photo is linked', async () => {
    oauthFindFirst.mockResolvedValue({
      photoUrl: 'https://provider.example/photo.jpg',
    });

    await service.setAvatar(7, 'provider');

    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: 7 },
      data: { avatarSource: 'provider' },
    });
  });

  it('rejects uploads whose bytes are not a real image', async () => {
    await expect(
      service.uploadAvatar(7, {
        buffer: Buffer.from('not an image at all'),
        mimetype: 'image/png',
        size: 19,
        originalname: 'avatar.png',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('rejects real images outside the allowlist (gif)', async () => {
    const gif = await sharp({
      create: {
        width: 4,
        height: 4,
        channels: 3,
        background: { r: 255, g: 0, b: 0 },
      },
    })
      .gif()
      .toBuffer();

    await expect(
      service.uploadAvatar(7, {
        buffer: gif,
        mimetype: 'image/gif',
        size: gif.length,
        originalname: 'a.gif',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('stores a valid upload re-encoded, trusting bytes over mimetype', async () => {
    const png = await sharp({
      create: {
        width: 8,
        height: 8,
        channels: 3,
        background: { r: 0, g: 128, b: 255 },
      },
    })
      .png()
      .toBuffer();

    const result = await service.uploadAvatar(7, {
      buffer: png,
      // Declared type lies; the real format wins.
      mimetype: 'image/jpeg',
      size: png.length,
      originalname: 'avatar.jpg',
    });

    expect(writeFile).toHaveBeenCalledWith(
      expect.stringContaining('avatars'),
      expect.any(Buffer),
    );
    const stored = vi.mocked(writeFile).mock.calls[0]?.[1] as Buffer;
    expect((await sharp(stored).metadata()).format).toBe('png');
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: 7 },
      data: { avatarSource: 'upload', avatarUploadMime: 'image/png' },
    });
    expect(result.avatar.source).toBe('starter');
  });

  it('strips EXIF metadata from uploaded jpeg avatars', async () => {
    const jpegWithExif = await sharp({
      create: {
        width: 8,
        height: 8,
        channels: 3,
        background: { r: 10, g: 20, b: 30 },
      },
    })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Copyright: 'secret-location' } } })
      .toBuffer();
    expect((await sharp(jpegWithExif).metadata()).exif).toBeDefined();

    await service.uploadAvatar(7, {
      buffer: jpegWithExif,
      mimetype: 'image/jpeg',
      size: jpegWithExif.length,
      originalname: 'avatar.jpg',
    });

    const stored = vi.mocked(writeFile).mock.calls[0]?.[1] as Buffer;
    const metadata = await sharp(stored).metadata();
    expect(metadata.format).toBe('jpeg');
    expect(metadata.exif).toBeUndefined();
  });

  it('redirects starter avatars to the web avatar file', async () => {
    await expect(service.resolveAvatar(7)).resolves.toEqual({
      redirectUrl: 'http://localhost:3001/avatars/dark-raincoat.webp',
    });
  });

  it('falls back to the anonymous avatar when an upload is missing', async () => {
    userFindUnique.mockResolvedValue({
      id: 7,
      avatarSource: 'upload',
      avatarStarter: null,
      avatarUploadMime: 'image/png',
    });

    await expect(service.resolveAvatar(7)).resolves.toEqual({
      redirectUrl: 'http://localhost:3001/avatars/anonymous.webp',
    });
  });

  it('serves the stored upload bytes when present', async () => {
    userFindUnique.mockResolvedValue({
      id: 7,
      avatarSource: 'upload',
      avatarStarter: null,
      avatarUploadMime: 'image/webp',
    });
    vi.mocked(readFile).mockResolvedValue(Buffer.from('bytes'));

    const result = await service.resolveAvatar(7);

    expect(result).toEqual({
      buffer: Buffer.from('bytes'),
      mime: 'image/webp',
    });
  });

  it('redirects provider avatars to the provider photo', async () => {
    userFindUnique.mockResolvedValue({
      id: 7,
      avatarSource: 'provider',
      avatarStarter: null,
      avatarUploadMime: null,
    });
    oauthFindFirst.mockResolvedValue({
      photoUrl: 'https://provider.example/photo.jpg',
    });

    await expect(service.resolveAvatar(7)).resolves.toEqual({
      redirectUrl: 'https://provider.example/photo.jpg',
    });
  });

  it('returns all four contribution families locked for a new account', async () => {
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
