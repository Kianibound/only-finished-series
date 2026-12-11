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
const preloadInFlight = new Set<string>();
const preloadAttempts = new Map<string, number>();

/** Placeholder/error retries: the backend background retry usually
 * populates the real image within seconds, so a couple of spaced
 * retries turn a placeholder-poisoned preload into a real warm cache. */
const PRELOAD_MAX_ATTEMPTS = 4;
const PRELOAD_RETRY_DELAY_MS = 2500;

/**
 * Warm the browser cache for an image the user is about to need
 * (hover/focus/touch/pointerdown intent on a card, next hero backdrop).
 * The transition overlay and the detail page use the identical proxy
 * URL, so by navigation time the image is already cached.
 *
 * Reliability: fetch (not Image) so the backend's X-Image-Placeholder
 * header is visible. A placeholder or failed response is NOT marked
 * done — it is retried a few times with a delay, because the real
 * image usually lands in the backend cache moments later. Marking it
 * done forever (the old behavior) left transition/detail reusing the
 * placeholder entry. Placeholder responses are served
 * max-age=0/must-revalidate, so retries and later <img> loads
 * revalidate instead of reusing the placeholder from HTTP cache.
 */
export function preloadImage(url: string | null | undefined): void {
  if (
    !url ||
    typeof window === 'undefined' ||
    preloaded.has(url) ||
    preloadInFlight.has(url)
  ) {
    return;
  }
  preloadInFlight.add(url);
  const attempt = (preloadAttempts.get(url) ?? 0) + 1;
  preloadAttempts.set(url, attempt);

  const retryOrGiveUp = () => {
    preloadInFlight.delete(url);
    if (attempt < PRELOAD_MAX_ATTEMPTS) {
      setTimeout(() => preloadImage(url), PRELOAD_RETRY_DELAY_MS);
    }
  };

  fetch(url, { priority: 'high' } as RequestInit)
    .then(async (response) => {
      // Consume the body so the full response lands in HTTP cache.
      await response.blob().catch(() => undefined);
      if (response.ok && !response.headers.has('x-image-placeholder')) {
        preloadInFlight.delete(url);
        preloadAttempts.delete(url);
        preloaded.add(url);
        return;
      }
      retryOrGiveUp();
    })
    .catch(retryOrGiveUp);
}

export function preloadBackdrop(path: string | null | undefined): void {
  preloadImage(imageUrl(path, 'backdrop'));
}

export interface SeriesArtworkPaths {
  backdropPath?: string | null | undefined;
  posterPath?: string | null | undefined;
}

/**
 * Warm everything the detail page shows above the fold: the backdrop
 * (page-transition reveal + detail banner, identical proxy URL) first,
 * then the large poster. Surfaces whose API payload has no backdrop
 * path still warm the poster.
 */
export function preloadSeriesArtwork(series: SeriesArtworkPaths): void {
  preloadImage(imageUrl(series.backdropPath, 'backdrop'));
  preloadImage(imageUrl(series.posterPath, 'poster-lg'));
}

/**
 * Intent handlers for any element linking to a series detail page.
 * Spread onto the link/button: hover, keyboard focus, touch and
 * pointerdown (last chance before click) all warm the artwork.
 * One shared helper so every card surface behaves identically.
 */
export function seriesArtworkPreloadProps(series: SeriesArtworkPaths) {
  const preload = () => preloadSeriesArtwork(series);
  return {
    onMouseEnter: preload,
    onFocus: preload,
    onTouchStart: preload,
    onPointerDown: preload,
  };
}

/**
 * Resolve once the image is decoded and paintable, or after `capMs` —
 * whichever comes first. Never rejects: callers (page transition) use
 * it to avoid revealing a late pop-in without ever hanging navigation
 * on a slow network.
 */
export function waitForImageDecode(
  url: string | null | undefined,
  capMs: number,
): Promise<void> {
  if (!url || typeof window === 'undefined') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const image = new window.Image();
    image.fetchPriority = 'high';
    const timer = setTimeout(resolve, capMs);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    image.onload = () => {
      image.decode().then(done, done);
    };
    image.onerror = done;
    image.src = url;
  });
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
