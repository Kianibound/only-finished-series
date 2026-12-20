/**
 * Image proxy presets. The frontend asks for a preset, never a raw size,
 * so the set of cacheable variants stays small and every variant is
 * sized for exactly where it is displayed. Height is the placeholder
 * aspect for that slot; real artwork is resized by width only and is
 * never cropped by the proxy.
 */
export const IMAGE_PRESETS = {
  /** Tiny poster thumbnails (search suggestions, profile comments). */
  thumb: { width: 92, height: 138, upstream: 'w185' },
  /** Cast/crew profile photos. */
  cast: { width: 185, height: 278, upstream: 'w185' },
  /** Poster cards in rails and grids (216px CSS, ~1.5x for retina). */
  'poster-card': { width: 342, height: 513, upstream: 'w342' },
  /** Larger posters (detail page, puzzle answer, daily pick). */
  'poster-lg': { width: 500, height: 750, upstream: 'w500' },
  /**
   * Blurred section washes, page-transition reveal, and the detail-page
   * banner (dimmed + masked): 780px is plenty and far faster to fetch
   * than the 1280px backdrop for a ~1s transition.
   */
  wash: { width: 780, height: 439, upstream: 'w780' },
  /** Hero backdrops only (full-screen, undimmed). */
  backdrop: { width: 1280, height: 720, upstream: 'w1280' },
} as const;

export type ImagePreset = keyof typeof IMAGE_PRESETS;

/** Single served format: see negotiateFormat. */
export type ImageFormat = 'webp';

/**
 * Upstream fetch priority. Wash/backdrop/poster-lg are the images a
 * navigation waits on (transition reveal, detail banner + poster, hero),
 * so their first fetches jump the upstream queue ahead of the dozens of
 * lazy poster-card/thumb/cast fetches a page burst generates. Without
 * this, a hover preload queued FIFO behind card posters and the
 * transition finished before its image arrived.
 */
export type ImageFetchPriority = 'high' | 'normal';

const HIGH_PRIORITY_PRESETS: ReadonlySet<ImagePreset> = new Set([
  'wash',
  'backdrop',
  'poster-lg',
]);

export function imagePresetPriority(preset: ImagePreset): ImageFetchPriority {
  return HIGH_PRIORITY_PRESETS.has(preset) ? 'high' : 'normal';
}

/**
 * YouTube thumbnail qualities are allowlisted separately from TMDB
 * presets. Output is capped at 640px wide because the trailer button
 * is at most 448 CSS px; maxresdefault therefore does not become an
 * unnecessarily large download.
 */
export const YOUTUBE_THUMBNAIL_QUALITIES = {
  mqdefault: { width: 320, height: 180 },
  hqdefault: { width: 480, height: 360 },
  sddefault: { width: 640, height: 480 },
  maxresdefault: { width: 640, height: 360 },
} as const;

export type YouTubeThumbnailQuality = keyof typeof YOUTUBE_THUMBNAIL_QUALITIES;

/**
 * TMDB image file names are a flat name with an image extension
 * (e.g. "abc123XYZ.jpg"). Anything else — slashes, dots-only segments,
 * query strings, other extensions — is rejected, which makes path
 * traversal and SSRF impossible: the upstream host and directory are
 * hard-coded in the service and only this file name is interpolated.
 */
const FILE_NAME_PATTERN = /^[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)$/;
const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

export function isImagePreset(value: string): value is ImagePreset {
  return Object.prototype.hasOwnProperty.call(IMAGE_PRESETS, value);
}

export function isValidImageFileName(value: string): boolean {
  return FILE_NAME_PATTERN.test(value);
}

export function isYouTubeVideoId(value: string): boolean {
  return YOUTUBE_VIDEO_ID_PATTERN.test(value);
}

export function isYouTubeThumbnailQuality(
  value: string,
): value is YouTubeThumbnailQuality {
  return Object.prototype.hasOwnProperty.call(
    YOUTUBE_THUMBNAIL_QUALITIES,
    value,
  );
}

/**
 * Always WebP, regardless of Accept. Serving AVIF to <img> requests and
 * WebP to fetch() preloads split both the browser and disk caches, so
 * preloads warmed a variant the page never used and every image was
 * downloaded/encoded twice. One format removes that whole class.
 */
export function negotiateFormat(acceptHeader: string | undefined): ImageFormat {
  void acceptHeader;
  return 'webp';
}
