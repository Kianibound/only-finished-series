import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { UpstreamPriorityGate, createPlaceholderImage } from './images.service';
import {
  imagePresetPriority,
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

describe('upstream fetch priority', () => {
  it('marks navigation artwork high priority, card artwork normal', () => {
    expect(imagePresetPriority('wash')).toBe('high');
    expect(imagePresetPriority('backdrop')).toBe('high');
    expect(imagePresetPriority('poster-lg')).toBe('high');
    expect(imagePresetPriority('poster-card')).toBe('normal');
    expect(imagePresetPriority('thumb')).toBe('normal');
    expect(imagePresetPriority('cast')).toBe('normal');
  });

  it('serves high-priority waiters before earlier normal waiters', async () => {
    const gate = new UpstreamPriorityGate(1);
    await gate.acquire('normal'); // occupy the only slot
    const order: string[] = [];
    const normalWaiter = gate.acquire('normal').then(() => {
      order.push('normal');
    });
    const highWaiter = gate.acquire('high').then(() => {
      order.push('high');
    });
    gate.release(); // frees one slot: high waiter must win it
    await highWaiter;
    expect(order).toEqual(['high']);
    gate.release();
    await normalWaiter;
    expect(order).toEqual(['high', 'normal']);
  });

  it('keeps FIFO order within a lane and respects the cap', async () => {
    const gate = new UpstreamPriorityGate(2);
    await gate.acquire('high');
    await gate.acquire('normal');
    const order: string[] = [];
    const first = gate.acquire('high').then(() => order.push('first'));
    const second = gate.acquire('high').then(() => order.push('second'));
    gate.release();
    await first;
    expect(order).toEqual(['first']);
    gate.release();
    await second;
    expect(order).toEqual(['first', 'second']);
  });
});
