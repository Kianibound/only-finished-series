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
import { join, resolve } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sharp from 'sharp';
import {
  IMAGE_PRESETS,
  type ImageFormat,
  type ImagePreset,
} from './images.types';

export interface ServedImage {
  body: Buffer;
  contentType: string;
  etag: string;
}

const UPSTREAM_BASE = 'https://image.tmdb.org/t/p';
const UPSTREAM_TIMEOUT_MS = 8_000;
const MAX_UPSTREAM_BYTES = 15 * 1024 * 1024;

/**
 * Image proxy + disk cache + recompression.
 *
 * Why: image.tmdb.org is slow/flaky from some networks (notably Tehran),
 * so browsers were waiting on — or failing — direct CDN requests for
 * every poster and backdrop. Now the browser only talks to our API:
 * the first request for an image fetches it upstream once, sharp
 * resizes/recompresses it to the exact display size as WebP/AVIF, and
 * the result is cached on disk and served with immutable cache
 * headers. Every later visitor (and every repeat view) gets the small
 * optimized file from our server / browser cache instead of the CDN.
 */
@Injectable()
export class ImagesService {
  private readonly logger = new Logger(ImagesService.name);
  private readonly cacheDir: string;
  private readonly maxCacheBytes: number;
  private writesSinceEvictionCheck = 0;
  /** Coalesces concurrent first-requests for the same image. */
  private readonly inFlight = new Map<string, Promise<ServedImage>>();

  constructor(configService: ConfigService) {
    const configured = configService.get<string>('IMAGE_CACHE_DIR');
    this.cacheDir = configured
      ? resolve(configured)
      : resolve(process.cwd(), '.cache', 'images');
    const maxMb = Number(
      configService.get<string>('IMAGE_CACHE_MAX_MB') ?? 2048,
    );
    this.maxCacheBytes =
      (Number.isFinite(maxMb) && maxMb > 0 ? maxMb : 2048) * 1024 * 1024;
  }

  async getImage(
    preset: ImagePreset,
    fileName: string,
    format: ImageFormat,
  ): Promise<ServedImage> {
    const cacheKey = `${preset}/${fileName}.${format}`;
    const etag = `"${createHash('sha256').update(cacheKey).digest('hex')}"`;
    const contentType = format === 'avif' ? 'image/avif' : 'image/webp';

    const cached = await this.readCache(preset, fileName, format);
    if (cached) {
      return { body: cached, contentType, etag };
    }

    let pending = this.inFlight.get(cacheKey);
    if (!pending) {
      pending = this.fetchAndStore(preset, fileName, format)
        .then((body) => ({ body, contentType, etag }))
        .finally(() => {
          this.inFlight.delete(cacheKey);
        });
      this.inFlight.set(cacheKey, pending);
    }
    return pending;
  }

  private cachePath(
    preset: ImagePreset,
    fileName: string,
    format: ImageFormat,
  ): string {
    // preset and fileName are allowlist-validated before reaching here,
    // so this join cannot escape cacheDir.
    return join(this.cacheDir, preset, `${fileName}.${format}`);
  }

  private async readCache(
    preset: ImagePreset,
    fileName: string,
    format: ImageFormat,
  ): Promise<Buffer | null> {
    try {
      return await readFile(this.cachePath(preset, fileName, format));
    } catch {
      return null;
    }
  }

  private async fetchAndStore(
    preset: ImagePreset,
    fileName: string,
    format: ImageFormat,
  ): Promise<Buffer> {
    const spec = IMAGE_PRESETS[preset];
    const upstreamUrl = `${UPSTREAM_BASE}/${spec.upstream}/${fileName}`;
    const original = await this.fetchUpstream(upstreamUrl);

    const pipeline = sharp(original).resize({
      width: spec.width,
      withoutEnlargement: true,
    });
    const body =
      format === 'avif'
        ? await pipeline.avif({ quality: 55 }).toBuffer()
        : await pipeline.webp({ quality: 72 }).toBuffer();

    // Write-then-rename so a concurrent reader never sees a partial file.
    const target = this.cachePath(preset, fileName, format);
    await mkdir(join(this.cacheDir, preset), { recursive: true });
    const temp = `${target}.tmp-${process.pid}-${Date.now()}`;
    await writeFile(temp, body);
    await rename(temp, target);
    this.writesSinceEvictionCheck += 1;
    if (this.writesSinceEvictionCheck >= 50) {
      this.writesSinceEvictionCheck = 0;
      void this.evictIfOverCap();
    }
    return body;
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
      for (const preset of Object.keys(IMAGE_PRESETS)) {
        const dir = join(this.cacheDir, preset);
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

  /** One retry: the upstream CDN is flaky, a second attempt often lands. */
  private async fetchUpstream(url: string): Promise<Buffer> {
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          headers: { accept: 'image/*' },
        });
        if (!response.ok) {
          throw new Error(`Upstream image responded ${response.status}`);
        }
        const body = Buffer.from(await response.arrayBuffer());
        if (body.length === 0 || body.length > MAX_UPSTREAM_BYTES) {
          throw new Error(`Upstream image size invalid: ${body.length}`);
        }
        return body;
      } catch (error) {
        lastError = error;
        this.logger.warn(
          `Image fetch attempt ${attempt + 1} failed for ${url}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error('Upstream image fetch failed');
  }
}
