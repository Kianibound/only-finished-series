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
export function preloadImage(
  url: string | null | undefined,
  priority: 'high' | 'low' = 'high',
): void {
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
      setTimeout(() => preloadImage(url, priority), PRELOAD_RETRY_DELAY_MS);
    }
  };

  fetch(url, { priority } as RequestInit)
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
 * Warm everything the detail page shows above the fold: the wash-size
 * backdrop first, then the large poster. The page-transition reveal and
 * the detail banner both use the 'wash' preset (780px, ~72 KB WebP) —
 * not the 1280px 'backdrop' (~169 KB) — because the banner is dimmed to
 * 40% opacity under a gradient mask and the transition lasts ~1s, so
 * the extra pixels were pure latency: the image often arrived after the
 * transition had already ended. Transition, banner, and this preload
 * all use the identical wash URL, so it is a cache hit end to end. The
 * hero keeps the full 1280px backdrop. Surfaces whose API payload has
 * no backdrop path still warm the poster.
 */
export function preloadSeriesArtwork(series: SeriesArtworkPaths): void {
  preloadImage(imageUrl(series.backdropPath, 'wash'));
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

/**
 * Idle viewport prefetch: while the browser is idle, warm the wash-size
 * backdrop of cards currently on screen, so a click is instant even
 * without a hover first (touch devices, fast clickers). Deliberately
 * conservative so it never competes with the page's own images:
 * - starts only after window load, inside requestIdleCallback;
 * - low-priority fetches, staggered, at most ~12 queued at a time;
 * - skipped entirely on Save-Data or 2g/slow-2g connections;
 * - only the wash variant (the transition/detail image), never posters.
 * Returns a cleanup function that stops observing the element.
 */
const IDLE_PREFETCH_MAX_QUEUED = 12;
const IDLE_PREFETCH_STAGGER_MS = 150;

const idlePrefetchQueue: string[] = [];
const idlePrefetchQueued = new Set<string>();
let idlePrefetchScheduled = false;
let idleObserver: IntersectionObserver | null = null;
const idleObservedPaths = new WeakMap<Element, string>();

function idlePrefetchAllowed(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (connection?.saveData) {
    return false;
  }
  const effectiveType = connection?.effectiveType;
  return effectiveType !== '2g' && effectiveType !== 'slow-2g';
}

function scheduleIdlePrefetchDrain(): void {
  if (idlePrefetchScheduled || idlePrefetchQueue.length === 0) {
    return;
  }
  idlePrefetchScheduled = true;
  const drainOne = () => {
    idlePrefetchScheduled = false;
    if (!idlePrefetchAllowed()) {
      idlePrefetchQueue.length = 0;
      idlePrefetchQueued.clear();
      return;
    }
    const url = idlePrefetchQueue.shift();
    if (!url) {
      return;
    }
    idlePrefetchQueued.delete(url);
    preloadImage(url, 'low');
    if (idlePrefetchQueue.length > 0) {
      idlePrefetchScheduled = true;
      setTimeout(() => {
        idlePrefetchScheduled = false;
        scheduleIdlePrefetchDrain();
      }, IDLE_PREFETCH_STAGGER_MS);
    }
  };
  const runWhenIdle = () => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(drainOne, { timeout: 2000 });
    } else {
      setTimeout(drainOne, 200);
    }
  };
  if (document.readyState === 'complete') {
    runWhenIdle();
  } else {
    window.addEventListener('load', runWhenIdle, { once: true });
  }
}

function enqueueIdlePrefetch(url: string): void {
  if (
    preloaded.has(url) ||
    preloadInFlight.has(url) ||
    idlePrefetchQueued.has(url) ||
    idlePrefetchQueue.length >= IDLE_PREFETCH_MAX_QUEUED ||
    !idlePrefetchAllowed()
  ) {
    return;
  }
  idlePrefetchQueue.push(url);
  idlePrefetchQueued.add(url);
  scheduleIdlePrefetchDrain();
}

export function observeIdleWashPrefetch(
  element: Element | null,
  backdropPath: string | null | undefined,
): () => void {
  const url = imageUrl(backdropPath, 'wash');
  if (!element || !url || typeof window === 'undefined') {
    return () => undefined;
  }
  if (!idleObserver) {
    idleObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) {
            continue;
          }
          const observedUrl = idleObservedPaths.get(entry.target);
          if (observedUrl) {
            enqueueIdlePrefetch(observedUrl);
          }
          idleObserver?.unobserve(entry.target);
        }
      },
      // Slightly ahead of the viewport so cards about to scroll in are
      // warmed too, without prefetching the whole grid.
      { rootMargin: '200px' },
    );
  }
  idleObservedPaths.set(element, url);
  idleObserver.observe(element);
  return () => {
    idleObserver?.unobserve(element);
    idleObservedPaths.delete(element);
  };
}
