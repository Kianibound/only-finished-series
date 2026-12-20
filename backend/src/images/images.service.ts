import { createHash } from 'node:crypto';
import {
  mkdir,
  readFile,
  readdir,
  rename,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { Agent, get as httpsGet } from 'node:https';
import { join, resolve } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sharp from 'sharp';
import {
  IMAGE_PRESETS,
  YOUTUBE_THUMBNAIL_QUALITIES,
  imagePresetPriority,
  type ImageFetchPriority,
  type ImageFormat,
  type ImagePreset,
  type YouTubeThumbnailQuality,
} from './images.types';

export interface ServedImage {
  body: Buffer;
  contentType: string;
  etag: string;
  /** True when real artwork is not ready; controller answers 503. */
  unavailable: boolean;
  cacheControl: string;
  /** Server-Timing header value (cache, queue, download, encode). */
  serverTiming: string;
}

interface FetchTimings {
  queueMs: number;
  downloadMs: number;
  encodeMs: number;
}

interface ImageDescriptor {
  /** Cache subdirectory; always one of our fixed preset names. */
  cacheDirectory: string;
  /** Flat cache file base name; always allowlist-validated. */
  cacheFileBase: string;
  upstreamUrl: string;
  width: number;
  height: number;
  /** Upstream queue lane; navigation-critical artwork goes first. */
  priority: ImageFetchPriority;
}

/**
 * Bounded upstream concurrency with two priority lanes. At most
 * `maxConcurrency` fetches run at once; when a slot frees, the oldest
 * high-priority waiter (transition/detail/hero artwork) takes it before
 * any normal waiter (lazy card posters). FIFO within each lane, so
 * normal traffic is delayed, never starved indefinitely by a single
 * burst — high-priority requests are few per navigation.
 * Exported for tests.
 */
export class UpstreamPriorityGate {
  private active = 0;
  private readonly highQueue: Array<() => void> = [];
  private readonly normalQueue: Array<() => void> = [];

  constructor(private readonly maxConcurrency: number) {}

  async acquire(priority: ImageFetchPriority): Promise<void> {
    if (this.active < this.maxConcurrency) {
      this.active += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      (priority === 'high' ? this.highQueue : this.normalQueue).push(resolve);
    });
    // The released slot is transferred directly to this waiter.
  }

  release(): void {
    const next = this.highQueue.shift() ?? this.normalQueue.shift();
    if (next) {
      next();
    } else {
      this.active -= 1;
    }
  }
}

/**
 * Idle + total download deadline: a slow-but-progressing download may
 * run up to the total cap, while a stalled one (no bytes for the idle
 * window) aborts early. Exported for tests.
 */
export class DownloadDeadline {
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly totalTimer: ReturnType<typeof setTimeout>;

  constructor(
    private readonly idleMs: number,
    totalMs: number,
    private readonly onTimeout: (reason: 'idle' | 'total') => void,
  ) {
    this.totalTimer = setTimeout(() => this.onTimeout('total'), totalMs);
    this.totalTimer.unref();
    this.armIdle();
  }

  activity(): void {
    this.armIdle();
  }

  clear(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
    }
    clearTimeout(this.totalTimer);
  }

  private armIdle(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
    }
    this.idleTimer = setTimeout(() => this.onTimeout('idle'), this.idleMs);
    this.idleTimer.unref();
  }
}

const TMDB_UPSTREAM_BASE = 'https://image.tmdb.org/t/p';
const YOUTUBE_UPSTREAM_BASE = 'https://i.ytimg.com/vi';
const ALLOWED_UPSTREAM_HOSTS = new Set(['image.tmdb.org', 'i.ytimg.com']);
export const UPSTREAM_IDLE_TIMEOUT_MS = 8_000;
export const UPSTREAM_TOTAL_TIMEOUT_MS = 30_000;
export const FOREGROUND_DEADLINE_MS = 15_000;
const BACKGROUND_RETRY_DELAY_MS = 10_000;
const MAX_UPSTREAM_BYTES = 15 * 1024 * 1024;
const MAX_UPSTREAM_CONCURRENCY = 6;
const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

// Image conversion is CPU work. Two libvips threads are enough for this
// workload and keep a burst of first-fetches from starving the API's
// event loop / request handling.
sharp.concurrency(2);

/**
 * Image proxy + disk cache + recompression.
 *
 * Why: image.tmdb.org and i.ytimg.com are slow/flaky from some networks
 * (notably Tehran), so browsers were waiting on — or failing — direct
 * CDN requests for posters, backdrops, and trailer thumbnails. Now the
 * browser only talks to our API. A cached image is a plain disk read.
 * A first fetch is coalesced per image, bounded by a global upstream
 * concurrency cap, given a foreground deadline, and then
 * resized/recompressed by sharp and disk-cached with immutable HTTP
 * headers. If upstream is too slow or fails, the request gets a
 * retryable 503 (never a fake-success placeholder) while the fetch /
 * one background retry populates the real image for the next view.
 */
@Injectable()
export class ImagesService {
  private readonly logger = new Logger(ImagesService.name);
  private readonly cacheDir: string;
  private readonly maxCacheBytes: number;
  private writesSinceEvictionCheck = 0;
  /** Coalesces concurrent first-requests for the same image. */
  private readonly inFlight = new Map<string, Promise<ServedImage>>();
  /** Keys with a delayed background retry already scheduled. */
  private readonly scheduledRetries = new Set<string>();
  /** Reused TLS connections to the two allowlisted upstream hosts. */
  private readonly upstreamAgent = new Agent({
    keepAlive: true,
    maxSockets: MAX_UPSTREAM_CONCURRENCY,
    timeout: UPSTREAM_IDLE_TIMEOUT_MS,
  });
  private readonly upstreamGate = new UpstreamPriorityGate(
    MAX_UPSTREAM_CONCURRENCY,
  );

  constructor(configService: ConfigService) {
    const configured = configService.get<string>('IMAGE_CACHE_DIR');
    this.cacheDir = configured
      ? resolve(configured)
      : resolve(process.cwd(), '.cache', 'images');
    const maxMb = Number(
      configService.get<string>('IMAGE_CACHE_MAX_MB') ?? 512,
    );
    this.maxCacheBytes =
      (Number.isFinite(maxMb) && maxMb > 0 ? maxMb : 512) * 1024 * 1024;
  }

  async getImage(
    preset: ImagePreset,
    fileName: string,
    format: ImageFormat,
  ): Promise<ServedImage> {
    const spec = IMAGE_PRESETS[preset];
    return this.getDescriptorImage(
      {
        cacheDirectory: preset,
        cacheFileBase: fileName,
        upstreamUrl: `${TMDB_UPSTREAM_BASE}/${spec.upstream}/${fileName}`,
        width: spec.width,
        height: spec.height,
        priority: imagePresetPriority(preset),
      },
      format,
    );
  }

  async getYouTubeThumbnail(
    videoId: string,
    quality: YouTubeThumbnailQuality,
    format: ImageFormat,
  ): Promise<ServedImage> {
    const spec = YOUTUBE_THUMBNAIL_QUALITIES[quality];
    return this.getDescriptorImage(
      {
        cacheDirectory: 'youtube',
        cacheFileBase: `${videoId}-${quality}.jpg`,
        upstreamUrl: `${YOUTUBE_UPSTREAM_BASE}/${videoId}/${quality}.jpg`,
        width: spec.width,
        height: spec.height,
        priority: 'normal',
      },
      format,
    );
  }

  private async getDescriptorImage(
    descriptor: ImageDescriptor,
    format: ImageFormat,
  ): Promise<ServedImage> {
    const cacheKey = `${descriptor.cacheDirectory}/${descriptor.cacheFileBase}.${format}`;
    const etag = `"${createHash('sha256').update(cacheKey).digest('hex')}"`;
    const contentType = 'image/webp';

    const cached = await this.readCache(descriptor, format);
    if (cached) {
      return {
        body: cached,
        contentType,
        etag,
        unavailable: false,
        cacheControl: IMMUTABLE_CACHE_CONTROL,
        serverTiming: 'cache;desc=HIT',
      };
    }

    const pending = this.ensureFetch(descriptor, format, cacheKey, etag);
    try {
      const image = await this.withForegroundDeadline(pending);
      this.logger.log(`Image MISS ${cacheKey} ${image.serverTiming}`);
      return image;
    } catch (error) {
      // The fetch itself keeps running after a deadline miss and will
      // populate the cache. If it ultimately fails, schedule exactly
      // one delayed retry. This request gets a retryable 503 so the
      // frontend skeleton + retry logic can surface the real image.
      void pending.catch(() => {
        this.scheduleBackgroundRetry(descriptor, format, cacheKey, etag);
      });
      this.logger.warn(
        `Image unavailable for ${cacheKey}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return {
        body: Buffer.alloc(0),
        contentType,
        etag,
        unavailable: true,
        cacheControl: 'no-store',
        serverTiming: 'cache;desc=MISS',
      };
    }
  }

  private ensureFetch(
    descriptor: ImageDescriptor,
    format: ImageFormat,
    cacheKey: string,
    etag: string,
  ): Promise<ServedImage> {
    let pending = this.inFlight.get(cacheKey);
    if (!pending) {
      pending = this.fetchAndStore(descriptor, format)
        .then(({ body, timings }) => ({
          body,
          contentType: 'image/webp',
          etag,
          unavailable: false,
          cacheControl: IMMUTABLE_CACHE_CONTROL,
          serverTiming:
            `cache;desc=MISS, queue;dur=${timings.queueMs}, ` +
            `download;dur=${timings.downloadMs}, ` +
            `encode;dur=${timings.encodeMs}`,
        }))
        .finally(() => {
          this.inFlight.delete(cacheKey);
        });
      this.inFlight.set(cacheKey, pending);
    }
    return pending;
  }

  private scheduleBackgroundRetry(
    descriptor: ImageDescriptor,
    format: ImageFormat,
    cacheKey: string,
    etag: string,
  ): void {
    if (this.scheduledRetries.has(cacheKey)) {
      return;
    }
    this.scheduledRetries.add(cacheKey);
    const timer = setTimeout(() => {
      this.scheduledRetries.delete(cacheKey);
      void this.ensureFetch(descriptor, format, cacheKey, etag).catch(
        (error: unknown) => {
          this.logger.warn(
            `Background image retry failed for ${cacheKey}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        },
      );
    }, BACKGROUND_RETRY_DELAY_MS);
    timer.unref();
  }

  private async withForegroundDeadline(
    pending: Promise<ServedImage>,
  ): Promise<ServedImage> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        pending,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new Error('Image fetch exceeded foreground deadline'));
          }, FOREGROUND_DEADLINE_MS);
          timer.unref();
        }),
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  private cachePath(descriptor: ImageDescriptor, format: ImageFormat): string {
    // Directory and file base are constructed only from allowlisted
    // presets, TMDB file names, and YouTube ids/qualities, so this join
    // cannot escape cacheDir.
    return join(
      this.cacheDir,
      descriptor.cacheDirectory,
      `${descriptor.cacheFileBase}.${format}`,
    );
  }

  private async readCache(
    descriptor: ImageDescriptor,
    format: ImageFormat,
  ): Promise<Buffer | null> {
    try {
      return await readFile(this.cachePath(descriptor, format));
    } catch {
      return null;
    }
  }

  private async fetchAndStore(
    descriptor: ImageDescriptor,
    format: ImageFormat,
  ): Promise<{ body: Buffer; timings: FetchTimings }> {
    const fetched = await this.fetchUpstream(
      descriptor.upstreamUrl,
      descriptor.priority,
    );

    const encodeStartedAt = Date.now();
    const body = await sharp(fetched.body)
      .resize({ width: descriptor.width, withoutEnlargement: true })
      .webp({ quality: 72 })
      .toBuffer();
    const encodeMs = Date.now() - encodeStartedAt;

    // Write-then-rename so a concurrent reader never sees a partial file.
    const target = this.cachePath(descriptor, format);
    await mkdir(join(this.cacheDir, descriptor.cacheDirectory), {
      recursive: true,
    });
    const temp = `${target}.tmp-${process.pid}-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2)}`;
    await writeFile(temp, body);
    await rename(temp, target);
    this.writesSinceEvictionCheck += 1;
    if (this.writesSinceEvictionCheck >= 50) {
      this.writesSinceEvictionCheck = 0;
      void this.evictIfOverCap();
    }
    return {
      body,
      timings: {
        queueMs: fetched.queueMs,
        downloadMs: fetched.downloadMs,
        encodeMs,
      },
    };
  }

  /**
   * Size cap with oldest-first eviction, checked every 50 writes so the
   * hot path stays a plain disk read. Evicted images simply re-fetch on
   * next request; correctness never depends on the cache.
   */
  private async evictIfOverCap(): Promise<void> {
    try {
      const entries: Array<{ path: string; size: number; mtime: number }> = [];
      let total = 0;
      let directories: string[] = [];
      try {
        directories = await readdir(this.cacheDir);
      } catch {
        return;
      }
      for (const directory of directories) {
        const dir = join(this.cacheDir, directory);
        let names: string[];
        try {
          names = await readdir(dir);
        } catch {
          continue;
        }
        for (const name of names) {
          const path = join(dir, name);
          const info = await stat(path).catch(() => null);
          if (info?.isFile()) {
            entries.push({ path, size: info.size, mtime: info.mtimeMs });
            total += info.size;
          }
        }
      }
      if (total <= this.maxCacheBytes) {
        return;
      }
      entries.sort((a, b) => a.mtime - b.mtime);
      for (const entry of entries) {
        if (total <= this.maxCacheBytes) {
          break;
        }
        await unlink(entry.path).catch(() => undefined);
        total -= entry.size;
      }
      this.logger.log(
        `Image cache eviction done; size now ~${Math.round(total / 1024 / 1024)}MB`,
      );
    } catch (error) {
      this.logger.warn(
        `Image cache eviction failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /**
   * Priority upstream gate. A home-page burst can ask for dozens of new
   * images at once; without this cap they all compete for the same slow
   * connection and every one becomes slower. Six in flight keeps the
   * pipe busy without turning first load into a thundering herd, and
   * high-priority lanes keep navigation artwork (transition wash,
   * detail poster) from queueing behind lazy card posters.
   */
  private async fetchUpstream(
    url: string,
    priority: ImageFetchPriority,
  ): Promise<{ body: Buffer; queueMs: number; downloadMs: number }> {
    const queuedAt = Date.now();
    await this.upstreamGate.acquire(priority);
    const queueMs = Date.now() - queuedAt;
    const downloadStartedAt = Date.now();
    try {
      const body = await this.fetchUpstreamOnce(url, 0);
      return { body, queueMs, downloadMs: Date.now() - downloadStartedAt };
    } finally {
      this.upstreamGate.release();
    }
  }

  private fetchUpstreamOnce(url: string, redirects: number): Promise<Buffer> {
    const target = new URL(url);
    if (
      target.protocol !== 'https:' ||
      !ALLOWED_UPSTREAM_HOSTS.has(target.hostname)
    ) {
      return Promise.reject(new Error(`Blocked upstream image host: ${url}`));
    }

    return new Promise<Buffer>((resolve, reject) => {
      let settled = false;
      const fail = (error: Error) => {
        if (!settled) {
          settled = true;
          reject(error);
        }
      };
      const succeed = (body: Buffer) => {
        if (!settled) {
          settled = true;
          resolve(body);
        }
      };

      const request = httpsGet(
        target,
        {
          agent: this.upstreamAgent,
          headers: { accept: 'image/*' },
        },
        (response) => {
          deadline.activity();
          const status = response.statusCode ?? 0;
          if (
            [301, 302, 303, 307, 308].includes(status) &&
            response.headers.location
          ) {
            response.resume();
            if (redirects >= 3) {
              fail(new Error('Too many upstream image redirects'));
              return;
            }
            const nextUrl = new URL(response.headers.location, target);
            this.fetchUpstreamOnce(nextUrl.toString(), redirects + 1).then(
              succeed,
              fail,
            );
            return;
          }
          if (status < 200 || status >= 300) {
            response.resume();
            fail(new Error(`Upstream image responded ${status}`));
            return;
          }

          const chunks: Buffer[] = [];
          let total = 0;
          response.on('data', (chunk: Buffer) => {
            deadline.activity();
            total += chunk.length;
            if (total > MAX_UPSTREAM_BYTES) {
              request.destroy(
                new Error(`Upstream image size invalid: ${total}`),
              );
              return;
            }
            chunks.push(chunk);
          });
          response.on('end', () => {
            const body = Buffer.concat(chunks);
            if (body.length === 0) {
              fail(new Error('Upstream image was empty'));
            } else {
              succeed(body);
            }
          });
          response.on('error', fail);
        },
      );

      const deadline = new DownloadDeadline(
        UPSTREAM_IDLE_TIMEOUT_MS,
        UPSTREAM_TOTAL_TIMEOUT_MS,
        (reason) => {
          request.destroy(
            new Error(
              reason === 'idle'
                ? 'Upstream image fetch stalled (idle timeout)'
                : 'Upstream image fetch exceeded total timeout',
            ),
          );
        },
      );
      request.on('error', fail);
      request.on('close', () => deadline.clear());
    });
  }
}
