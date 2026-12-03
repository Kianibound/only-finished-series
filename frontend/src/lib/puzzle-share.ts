export type ShareNetwork = 'x' | 'telegram' | 'whatsapp' | 'instagram';

export const PENDING_SHARE_KEY = 'puzzle_pending_share';

export interface PendingShare {
  network: ShareNetwork;
  puzzleId: number;
  puzzleNumber: number;
  points: number;
}

export type ShareVariant = '1x1' | '9x16' | '16x9';

export const SHARE_VARIANTS: Record<
  ShareVariant,
  { width: number; height: number }
> = {
  '1x1': { width: 1080, height: 1080 },
  '9x16': { width: 1080, height: 1920 },
  '16x9': { width: 1600, height: 900 },
};

export const NETWORK_VARIANTS: Record<ShareNetwork, ShareVariant> = {
  x: '16x9',
  telegram: '16x9',
  whatsapp: '9x16',
  instagram: '1x1',
};

export const SHARE_TITLE = "I solved this week's series puzzle!";
export const SITE_NAME = 'Only Finished Series';
export const SITE_HOST = 'onlyfinishedseries.com';

export interface ShareCardData {
  guest: boolean;
  points: number;
  total: number | null;
  puzzleNumber: number;
  name: string | null;
  avatar: string | null;
  watchedHours: number | null;
  variant: ShareVariant;
}

function clampInt(
  value: string | null,
  min: number,
  max: number,
  fallback = 0,
): number {
  const numeric = Number(value);

  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, Math.floor(numeric)));
}

export function parseShareParams(params: URLSearchParams): ShareCardData {
  const rawVariant = params.get('v');
  const variant: ShareVariant =
    rawVariant === '1x1' || rawVariant === '9x16' || rawVariant === '16x9'
      ? rawVariant
      : '16x9';
  const name = params.get('n')?.trim().slice(0, 40) || null;
  const rawAvatar = params.get('a')?.trim().slice(0, 500) ?? null;
  const avatar =
    rawAvatar &&
    (/^https?:\/\//i.test(rawAvatar) ||
      /^\/avatars\/[a-z0-9-]+\.webp$/i.test(rawAvatar))
      ? rawAvatar
      : null;
  const rawTotal = params.get('tot');

  return {
    guest: params.get('g') === '1' || !name,
    points: clampInt(params.get('pts'), 0, 100),
    total: rawTotal === null ? null : clampInt(rawTotal, 0, 10_000_000),
    puzzleNumber: clampInt(params.get('p'), 1, 99_999, 1),
    name,
    avatar,
    watchedHours:
      params.get('h') === null ? null : clampInt(params.get('h'), 0, 1_000_000),
    variant,
  };
}

export function shareParams(
  data: Omit<ShareCardData, 'variant'>,
  variant: ShareVariant,
): string {
  const params = new URLSearchParams({
    p: String(data.puzzleNumber),
    pts: String(data.points),
    g: data.guest ? '1' : '0',
    v: variant,
  });

  if (data.total !== null) {
    params.set('tot', String(data.total));
  }

  if (data.name) {
    params.set('n', data.name);
  }

  if (data.avatar) {
    params.set('a', data.avatar);
  }

  if (data.watchedHours !== null) {
    params.set('h', String(data.watchedHours));
  }

  return params.toString();
}

export function shareImagePath(
  data: Omit<ShareCardData, 'variant'>,
  variant: ShareVariant,
): string {
  return `/puzzles/share-image?${shareParams(data, variant)}`;
}

export function sharePagePath(
  data: Omit<ShareCardData, 'variant'>,
  variant: ShareVariant,
): string {
  return `/puzzles/share?${shareParams(data, variant)}`;
}

export function buildCaption(
  data: Pick<ShareCardData, 'guest' | 'points' | 'total' | 'puzzleNumber'>,
): string {
  let caption = `I solved this week's series puzzle on ${SITE_NAME} — ${data.points} points for Puzzle #${data.puzzleNumber}!`;

  if (!data.guest && data.total !== null) {
    caption += ` My total so far: ${data.total} points.`;
  }

  return caption;
}

export function buildIntent(
  network: ShareNetwork,
  caption: string,
  pageUrl: string,
): string | null {
  switch (network) {
    case 'x':
      return `https://twitter.com/intent/tweet?text=${encodeURIComponent(
        caption,
      )}&url=${encodeURIComponent(pageUrl)}`;
    case 'telegram':
      return `https://t.me/share/url?url=${encodeURIComponent(
        pageUrl,
      )}&text=${encodeURIComponent(caption)}`;
    case 'whatsapp':
      return `https://wa.me/?text=${encodeURIComponent(`${caption} ${pageUrl}`)}`;
    case 'instagram':
    default:
      return null;
  }
}

function absolute(path: string): string {
  if (typeof window === 'undefined') {
    return path;
  }

  return new URL(path, window.location.origin).toString();
}

function supportsFileShare(): boolean {
  if (
    typeof navigator === 'undefined' ||
    !navigator.share ||
    !navigator.canShare
  ) {
    return false;
  }

  try {
    const probe = new File([new Blob([], { type: 'image/png' })], 'probe.png', {
      type: 'image/png',
    });

    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export async function shareToNetwork(
  network: ShareNetwork,
  data: Omit<ShareCardData, 'variant'>,
): Promise<'share-sheet' | 'intent' | 'image'> {
  const variant = NETWORK_VARIANTS[network];
  const imageUrl = absolute(shareImagePath(data, variant));
  const pageUrl = absolute(sharePagePath(data, variant));
  const caption = buildCaption(data);

  if (supportsFileShare()) {
    let file: File | null = null;

    try {
      const response = await fetch(imageUrl);

      if (!response.ok) {
        throw new Error('Could not load the share image');
      }

      const blob = await response.blob();
      file = new File([blob], `puzzle-${data.puzzleNumber}-${variant}.png`, {
        type: 'image/png',
      });
    } catch {
      // Fall back to a web intent below.
    }

    if (file && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          text: `${caption} ${pageUrl}`,
          title: SHARE_TITLE,
        });
        return 'share-sheet';
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return 'share-sheet';
        }
      }
    }
  }

  if (network === 'instagram') {
    if (typeof window !== 'undefined') {
      window.open(imageUrl, '_blank', 'noopener,noreferrer');
    }

    try {
      await navigator.clipboard.writeText(`${caption} ${pageUrl}`);
    } catch {
      // Clipboard may be unavailable; the image is still open.
    }

    return 'image';
  }

  const intent = buildIntent(network, caption, pageUrl);

  if (intent && typeof window !== 'undefined') {
    window.open(intent, '_blank', 'noopener,noreferrer');
  }

  return 'intent';
}
