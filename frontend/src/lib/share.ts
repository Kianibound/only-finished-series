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

export type ShareResult = 'share-sheet' | 'intent' | 'image';

export interface ShareCardTarget {
  imagePath: string;
  pagePath: string;
  caption: string;
  title: string;
  fileName: string;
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

export async function shareCard(
  network: ShareNetwork,
  target: ShareCardTarget,
): Promise<ShareResult> {
  const imageUrl = absolute(target.imagePath);
  const pageUrl = absolute(target.pagePath);

  if (supportsFileShare()) {
    let file: File | null = null;

    try {
      const response = await fetch(imageUrl);

      if (!response.ok) {
        throw new Error('Could not load the share image');
      }

      const blob = await response.blob();
      file = new File([blob], target.fileName, { type: 'image/png' });
    } catch {
      // Fall back to a web intent below.
    }

    if (file && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          text: `${target.caption} ${pageUrl}`,
          title: target.title,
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
      await navigator.clipboard.writeText(`${target.caption} ${pageUrl}`);
    } catch {
      // Clipboard may be unavailable; the image is still open.
    }

    return 'image';
  }

  const intent = buildIntent(network, target.caption, pageUrl);

  if (intent && typeof window !== 'undefined') {
    window.open(intent, '_blank', 'noopener,noreferrer');
  }

  return 'intent';
}
