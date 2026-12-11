import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { createPlaceholderImage } from './images.service';
import {
  isImagePreset,
  isValidImageFileName,
  isYouTubeThumbnailQuality,
  isYouTubeVideoId,
  negotiateFormat,
} from './images.types';

describe('image proxy validation', () => {
  it('accepts only known presets', () => {
    expect(isImagePreset('poster-card')).toBe(true);
    expect(isImagePreset('backdrop')).toBe(true);
    expect(isImagePreset('original')).toBe(false);
    expect(isImagePreset('../../etc')).toBe(false);
    expect(isImagePreset('')).toBe(false);
  });

  it('accepts flat TMDB file names', () => {
    expect(isValidImageFileName('abc123XYZ.jpg')).toBe(true);
    expect(isValidImageFileName('a-b_c.png')).toBe(true);
    expect(isValidImageFileName('x.webp')).toBe(true);
  });

  it('rejects traversal, paths, and non-image names', () => {
    expect(isValidImageFileName('../secret.jpg')).toBe(false);
    expect(isValidImageFileName('..%2fsecret.jpg')).toBe(false);
    expect(isValidImageFileName('a/b.jpg')).toBe(false);
    expect(isValidImageFileName('a.jpg?x=1')).toBe(false);
    expect(isValidImageFileName('a.exe')).toBe(false);
    expect(isValidImageFileName('.jpg')).toBe(false);
    expect(isValidImageFileName('a..jpg')).toBe(false);
    expect(isValidImageFileName('')).toBe(false);
  });

  it('accepts only 11-character YouTube video ids', () => {
    expect(isYouTubeVideoId('KPLWWIOCOOQ')).toBe(true);
    expect(isYouTubeVideoId('a-b_c123456')).toBe(true);
    expect(isYouTubeVideoId('KPLWWIOCOO')).toBe(false);
    expect(isYouTubeVideoId('KPLWWIOCOOQQ')).toBe(false);
    expect(isYouTubeVideoId('../../etc/passwd')).toBe(false);
    expect(isYouTubeVideoId('KPLWWIOCO.Q')).toBe(false);
    expect(isYouTubeVideoId('')).toBe(false);
  });

  it('accepts only allowlisted YouTube thumbnail qualities', () => {
    expect(isYouTubeThumbnailQuality('mqdefault')).toBe(true);
    expect(isYouTubeThumbnailQuality('hqdefault')).toBe(true);
    expect(isYouTubeThumbnailQuality('sddefault')).toBe(true);
    expect(isYouTubeThumbnailQuality('maxresdefault')).toBe(true);
    expect(isYouTubeThumbnailQuality('default')).toBe(false);
    expect(isYouTubeThumbnailQuality('hq720')).toBe(false);
    expect(isYouTubeThumbnailQuality('../../etc')).toBe(false);
    expect(isYouTubeThumbnailQuality('')).toBe(false);
  });

  it('negotiates AVIF only when advertised', () => {
    expect(negotiateFormat('image/avif,image/webp,*/*')).toBe('avif');
    expect(negotiateFormat('image/webp,*/*')).toBe('webp');
    expect(negotiateFormat(undefined)).toBe('webp');
  });

  it('generates a placeholder at the requested aspect and format', async () => {
    const webp = await createPlaceholderImage(342, 513, 'webp');
    const webpMetadata = await sharp(webp).metadata();
    expect(webpMetadata.format).toBe('webp');
    expect(webpMetadata.width).toBe(342);
    expect(webpMetadata.height).toBe(513);

    const avif = await createPlaceholderImage(640, 360, 'avif');
    const avifMetadata = await sharp(avif).metadata();
    expect(avifMetadata.format).toBe('heif');
    expect(avifMetadata.width).toBe(640);
    expect(avifMetadata.height).toBe(360);
  });
});
