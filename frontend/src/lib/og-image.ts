import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { API_BASE_URL } from '@/lib/api-client';
import { getSiteUrl } from '@/lib/site-url';

let fontsPromise: Promise<{ regular: Buffer; bold: Buffer }> | null = null;

export function loadOgFonts(): Promise<{ regular: Buffer; bold: Buffer }> {
  if (!fontsPromise) {
    fontsPromise = Promise.all([
      readFile(join(process.cwd(), 'public/fonts/Poppins-Regular.ttf')),
      readFile(join(process.cwd(), 'public/fonts/Poppins-Bold.ttf')),
    ])
      .then(([regular, bold]) => ({ regular, bold }))
      .catch((error: unknown) => {
        fontsPromise = null;
        throw error;
      });
  }

  return fontsPromise;
}

const FALLBACK_AVATAR =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

async function toPngDataUri(input: Buffer): Promise<string> {
  const png = await sharp(input)
    .resize(240, 240, { fit: 'cover' })
    .png()
    .toBuffer();

  return `data:image/png;base64,${png.toString('base64')}`;
}

function avatarHosts(): Set<string> {
  const hosts = new Set<string>();

  for (const value of [getSiteUrl(), API_BASE_URL]) {
    try {
      hosts.add(new URL(value).host.toLowerCase());
    } catch {
      // Ignore malformed configuration values.
    }
  }

  return hosts;
}

function isAllowedAvatarUrl(avatar: string): boolean {
  try {
    const url = new URL(avatar);
    return (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      avatarHosts().has(url.host.toLowerCase())
    );
  } catch {
    return false;
  }
}

export async function loadOgAvatar(
  avatar: string | null,
  guest: boolean,
): Promise<string> {
  if (!guest && avatar) {
    try {
      if (!/^https?:\/\//i.test(avatar)) {
        const relative = avatar.startsWith('/') ? avatar.slice(1) : avatar;
        const file = await readFile(join(process.cwd(), 'public', relative));
        return await toPngDataUri(file);
      }

      if (isAllowedAvatarUrl(avatar)) {
        const response = await fetch(avatar);

        if (response.ok) {
          return await toPngDataUri(Buffer.from(await response.arrayBuffer()));
        }
      }
    } catch {
      // Fall through to the anonymous avatar.
    }
  }

  try {
    const file = await readFile(
      join(process.cwd(), 'public/avatars/anonymous.webp'),
    );
    return await toPngDataUri(file);
  } catch {
    return FALLBACK_AVATAR;
  }
}
