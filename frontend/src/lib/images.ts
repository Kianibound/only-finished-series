import { API_BASE_URL } from './api-client';

/**
 * All TMDB imagery is served through our own image proxy
 * (backend/src/images): first request fetches from the TMDB CDN once,
 * sharp resizes/recompresses to the preset size as WebP/AVIF, and the
 * result is disk-cached and served with immutable cache headers.
 * Browsers therefore never wait on image.tmdb.org directly — which is
 * slow/flaky from some networks — and every image is exactly the size
 * it is displayed at. See docs/images.md.
 */
export type ImagePreset =
  'thumb' | 'cast' | 'poster-card' | 'poster-lg' | 'wash' | 'backdrop';

/** Proxy URL for a TMDB image path ("/abc.jpg"), or null when absent. */
export function imageUrl(
  path: string | null | undefined,
  preset: ImagePreset,
): string | null {
  if (!path) {
    return null;
  }
  const fileName = path.replace(/^\//, '');
  return `${API_BASE_URL}/images/${preset}/${fileName}`;
}

/**
 * Tiny inline blur placeholder (dark gradient). A generated per-image
 * blur would cost an extra request per card; the skeleton + this
 * gradient gives the same no-layout-shift, no-white-flash effect.
 */
export const BLUR_DATA_URL =
  'data:image/svg+xml;base64,' +
  'PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4IiBoZWlnaHQ9IjEyIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjAiIHkyPSIxIj48c3RvcCBvZmZzZXQ9IjAiIHN0b2AtY29sb3I9IiMxODIwMjciLz48c3RvcCBvZmZzZXQ9IjEiIHN0b2AtY29sb3I9IiMwOTA5MGIiLz48L2xpbmVhckdyYWRpZW50PjwvZGVmcz48cmVjdCB3aWR0aD0iOCIgaGVpZ2h0PSIxMiIgZmlsbD0idXJsKCNnKSIvPjwvc3ZnPg==';

const preloaded = new Set<string>();

/**
 * Warm the browser cache for an image the user is about to need
 * (hover/focus/touch intent on a card, next hero backdrop). The
 * transition overlay and the detail page use the identical proxy URL,
 * so by navigation time the image is already cached.
 */
export function preloadImage(url: string | null | undefined): void {
  if (!url || typeof window === 'undefined' || preloaded.has(url)) {
    return;
  }
  preloaded.add(url);
  const image = new window.Image();
  image.src = url;
}

export function preloadBackdrop(path: string | null | undefined): void {
  preloadImage(imageUrl(path, 'backdrop'));
}

export type YouTubeThumbnailQuality =
  'mqdefault' | 'hqdefault' | 'sddefault' | 'maxresdefault';

/**
 * Trailer thumbnails go through the same backend proxy/cache as TMDB
 * artwork. Direct i.ytimg.com requests (and Next optimizer fetches of
 * them) fail on the same slow/flaky networks as the TMDB CDN.
 */
export function youtubeThumbnailUrl(
  videoId: string,
  quality: YouTubeThumbnailQuality,
): string {
  return `${API_BASE_URL}/images/youtube/${encodeURIComponent(videoId)}/${quality}`;
}
