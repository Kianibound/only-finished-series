import { describe, expect, it, vi } from 'vitest';
import { ImagesController } from './images.controller';
import {
  DownloadDeadline,
  FOREGROUND_DEADLINE_MS,
  UPSTREAM_IDLE_TIMEOUT_MS,
  UPSTREAM_TOTAL_TIMEOUT_MS,
  UpstreamPriorityGate,
  type ServedImage,
} from './images.service';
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

  it('always serves WebP regardless of Accept', () => {
    expect(negotiateFormat('*/*')).toBe('webp');
    expect(negotiateFormat('image/avif,image/webp,*/*')).toBe('webp');
    expect(negotiateFormat('image/webp,*/*')).toBe('webp');
    expect(negotiateFormat(undefined)).toBe('webp');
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

describe('image timeouts', () => {
  it('uses idle/total/foreground limits that fit a slow link', () => {
    expect(UPSTREAM_IDLE_TIMEOUT_MS).toBe(8_000);
    expect(UPSTREAM_TOTAL_TIMEOUT_MS).toBe(30_000);
    expect(FOREGROUND_DEADLINE_MS).toBe(15_000);
  });

  it('lets a slow-but-progressing download complete', () => {
    vi.useFakeTimers();
    try {
      const onTimeout = vi.fn();
      const deadline = new DownloadDeadline(8_000, 30_000, onTimeout);
      // Bytes every 5s: idle window never expires, total not reached.
      for (let elapsed = 0; elapsed < 25_000; elapsed += 5_000) {
        vi.advanceTimersByTime(5_000);
        deadline.activity();
      }
      expect(onTimeout).not.toHaveBeenCalled();
      deadline.clear();
    } finally {
      vi.useRealTimers();
    }
  });

  it('aborts a stalled download after the idle timeout', () => {
    vi.useFakeTimers();
    try {
      const onTimeout = vi.fn();
      const deadline = new DownloadDeadline(8_000, 30_000, onTimeout);
      vi.advanceTimersByTime(8_000);
      expect(onTimeout).toHaveBeenCalledWith('idle');
      deadline.clear();
    } finally {
      vi.useRealTimers();
    }
  });

  it('caps even a progressing download at the total timeout', () => {
    vi.useFakeTimers();
    try {
      const onTimeout = vi.fn();
      const deadline = new DownloadDeadline(8_000, 30_000, onTimeout);
      for (let elapsed = 0; elapsed < 30_000; elapsed += 5_000) {
        vi.advanceTimersByTime(5_000);
        deadline.activity();
      }
      expect(onTimeout).toHaveBeenCalledWith('total');
      deadline.clear();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('image controller responses', () => {
  function fakeResponse() {
    const headers = new Map<string, string>();
    const response = {
      headers,
      statusCode: 0,
      body: undefined as Buffer | undefined,
      setHeader(name: string, value: string) {
        headers.set(name, value);
      },
      status(code: number) {
        response.statusCode = code;
        return response;
      },
      end(body?: Buffer) {
        response.body = body;
      },
    };
    return response;
  }

  function controllerWith(image: ServedImage) {
    return new ImagesController({
      getImage: async () => image,
      getYouTubeThumbnail: async () => image,
    } as never);
  }

  it('answers 503 with Retry-After, never a 200 placeholder', async () => {
    const controller = controllerWith({
      body: Buffer.alloc(0),
      contentType: 'image/webp',
      etag: '"x"',
      unavailable: true,
      cacheControl: 'no-store',
      serverTiming: 'cache;desc=MISS',
    });
    const response = fakeResponse();
    await controller.getImage(
      'wash',
      'abc.jpg',
      'image/avif,image/webp,*/*',
      undefined,
      response as never,
    );
    expect(response.statusCode).toBe(503);
    expect(response.headers.get('Retry-After')).toBe('2');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Cross-Origin-Resource-Policy')).toBe(
      'cross-origin',
    );
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.body).toBeUndefined();
  });

  it('serves WebP with Server-Timing and no Vary on success', async () => {
    const controller = controllerWith({
      body: Buffer.from('webp-bytes'),
      contentType: 'image/webp',
      etag: '"x"',
      unavailable: false,
      cacheControl: 'public, max-age=31536000, immutable',
      serverTiming: 'cache;desc=HIT',
    });
    const response = fakeResponse();
    await controller.getImage(
      'wash',
      'abc.jpg',
      '*/*',
      undefined,
      response as never,
    );
    expect(response.statusCode).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/webp');
    expect(response.headers.get('Server-Timing')).toBe('cache;desc=HIT');
    expect(response.headers.has('Vary')).toBe(false);
  });
});
