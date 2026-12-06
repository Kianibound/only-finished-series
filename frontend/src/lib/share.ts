export type ShareNetwork = 'x' | 'telegram' | 'whatsapp' | 'instagram';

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

export type ShareResult = 'share-sheet' | 'intent' | 'image' | 'instagram';

export interface ShareCardTarget {
  imagePath: string;
  pagePath: string;
  caption: string;
  title: string;
  fileName: string;
  /**
   * A shorter caption for X, whose posts are limited to 280 characters.
   * Other networks keep the full caption.
   */
  xCaption?: string;
  /**
   * A short link for X in the native share sheet, where the text carries the
   * link at full length. The full share-page URL stays in the X web intent,
   * where it counts as a short link and its OG tags attach the card image.
   */
  shortPath?: string;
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

/**
 * True on desktop browsers (Windows/macOS/Linux with a mouse or trackpad).
 * Their OS share sheet has no app that accepts an image file, so
 * navigator.share is a dead end there — the sheet opens empty and the share
 * dies when the user closes it. Those browsers go straight to the network's
 * web intent instead.
 */
function isDesktopShare(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  try {
    return window.matchMedia('(pointer: fine)').matches;
  } catch {
    return false;
  }
}

const imageCache = new Map<string, Promise<File | null>>();

/**
 * Downloads the share image ahead of time so the share dialog can open with
 * the correct file as soon as the user clicks a network.
 */
export function prefetchShareImage(
  target: ShareCardTarget,
): Promise<File | null> {
  const imageUrl = absolute(target.imagePath);
  const cached = imageCache.get(imageUrl);

  if (cached) {
    return cached;
  }

  const promise = (async (): Promise<File | null> => {
    try {
      const response = await fetch(imageUrl);

      if (!response.ok) {
        return null;
      }

      const blob = await response.blob();

      return new File([blob], target.fileName, {
        type: blob.type || 'image/png',
      });
    } catch {
      return null;
    }
  })();

  imageCache.set(imageUrl, promise);

  promise.then((file) => {
    if (!file) {
      imageCache.delete(imageUrl);
    }
  });

  return promise;
}

function openImageTab(imageUrl: string, caption: string): ShareResult {
  if (typeof window !== 'undefined') {
    window.open(imageUrl, '_blank', 'noopener,noreferrer');
  }

  try {
    void navigator.clipboard.writeText(caption);
  } catch {
    // Clipboard may be unavailable; the image is still open.
  }

  return 'image';
}

/**
 * Instagram has no web share intent, so the card cannot be posted for the
 * user. Instead: download the card image, copy the caption, and open
 * Instagram itself — the user uploads the image there and pastes the caption.
 */
function openInstagram(
  imageUrl: string,
  fileName: string,
  caption: string,
): ShareResult {
  if (typeof window !== 'undefined') {
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();

    window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
  }

  try {
    void navigator.clipboard.writeText(caption);
  } catch {
    // Clipboard may be unavailable; Instagram is still open.
  }

  return 'instagram';
}

export function shareCard(
  network: ShareNetwork,
  target: ShareCardTarget,
): Promise<ShareResult> {
  const imageUrl = absolute(target.imagePath);
  const pageUrl = absolute(target.pagePath);
  const captionWithUrl = `${target.caption} ${pageUrl}`;
  // X posts are limited to 280 characters. The short caption plus the short
  // link keeps an X post well under that limit even when the link is counted
  // at full length; the full share-page URL stays in the web intent, where
  // it counts as a short link and its OG tags attach the card image.
  const xCaption = target.xCaption ?? target.caption;
  const xSheetText = `${xCaption} ${absolute(target.shortPath ?? target.pagePath)}`;
  const sheetText = network === 'x' ? xSheetText : captionWithUrl;
  const intent = buildIntent(
    network,
    network === 'x' ? xCaption : target.caption,
    pageUrl,
  );

  // Desktop first: skip the native share sheet entirely — it cannot deliver
  // an image file, so go straight to the network (or the image tab).
  if (isDesktopShare()) {
    if (network === 'instagram') {
      return Promise.resolve(
        openInstagram(imageUrl, target.fileName, captionWithUrl),
      );
    }

    if (intent === null) {
      return Promise.resolve(openImageTab(imageUrl, captionWithUrl));
    }

    if (typeof window !== 'undefined') {
      window.open(intent, '_blank', 'noopener,noreferrer');
    }

    return Promise.resolve('intent');
  }

  if (!supportsFileShare()) {
    if (network === 'instagram') {
      return Promise.resolve(
        openInstagram(imageUrl, target.fileName, captionWithUrl),
      );
    }

    if (intent === null) {
      return Promise.resolve(openImageTab(imageUrl, captionWithUrl));
    }

    if (typeof window !== 'undefined') {
      window.open(intent, '_blank', 'noopener,noreferrer');
    }

    return Promise.resolve('intent');
  }

  return (async (): Promise<ShareResult> => {
    const file = await prefetchShareImage(target);

    if (file && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          text: sheetText,
          title: target.title,
        });
        return 'share-sheet';
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return 'share-sheet';
        }
      }
    }

    if (network === 'instagram') {
      return openInstagram(imageUrl, target.fileName, captionWithUrl);
    }

    if (intent === null) {
      return openImageTab(imageUrl, captionWithUrl);
    }

    if (typeof window !== 'undefined') {
      window.location.href = intent;
    }

    return 'intent';
  })();
}
