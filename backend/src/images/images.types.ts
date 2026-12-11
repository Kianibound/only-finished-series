/**
 * Image proxy presets. The frontend asks for a preset, never a raw size,
 * so the set of cacheable variants stays small and every variant is
 * sized for exactly where it is displayed.
 */
export const IMAGE_PRESETS = {
  /** Tiny poster thumbnails (search suggestions, profile comments). */
  thumb: { width: 92, upstream: 'w185' },
  /** Cast/crew profile photos. */
  cast: { width: 185, upstream: 'w185' },
  /** Poster cards in rails and grids (216px CSS, ~1.5x for retina). */
  'poster-card': { width: 342, upstream: 'w342' },
  /** Larger posters (detail page, puzzle answer, daily pick). */
  'poster-lg': { width: 500, upstream: 'w500' },
  /** Blurred section washes: heavily blurred, so 780px is plenty. */
  wash: { width: 780, upstream: 'w780' },
  /** Hero / page-transition / detail backdrops. */
  backdrop: { width: 1280, upstream: 'w1280' },
} as const;

export type ImagePreset = keyof typeof IMAGE_PRESETS;

export type ImageFormat = 'avif' | 'webp';

/**
 * TMDB image file names are a flat name with an image extension
 * (e.g. "abc123XYZ.jpg"). Anything else — slashes, dots-only segments,
 * query strings, other extensions — is rejected, which makes path
 * traversal and SSRF impossible: the upstream host and directory are
 * hard-coded in the service and only this file name is interpolated.
 */
const FILE_NAME_PATTERN = /^[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)$/;

export function isImagePreset(value: string): value is ImagePreset {
  return Object.prototype.hasOwnProperty.call(IMAGE_PRESETS, value);
}

export function isValidImageFileName(value: string): boolean {
  return FILE_NAME_PATTERN.test(value);
}

/** AVIF when the browser advertises it, WebP otherwise. */
export function negotiateFormat(acceptHeader: string | undefined): ImageFormat {
  return acceptHeader?.includes('image/avif') ? 'avif' : 'webp';
}
