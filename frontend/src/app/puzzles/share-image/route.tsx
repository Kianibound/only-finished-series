import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import sharp from 'sharp';
import { API_BASE_URL } from '@/lib/api-client';
import {
  parseShareParams,
  SHARE_VARIANTS,
  SHARE_TITLE,
  SITE_HOST,
  SITE_NAME,
} from '@/lib/puzzle-share';
import { getSiteUrl } from '@/lib/site-url';

let fontsPromise: Promise<{ regular: Buffer; bold: Buffer }> | null = null;

function loadFonts(): Promise<{ regular: Buffer; bold: Buffer }> {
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

async function loadAvatar(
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

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const data = parseShareParams(url.searchParams);
  const { width, height } = SHARE_VARIANTS[data.variant];
  const { regular, bold } = await loadFonts();

  const name = data.guest ? 'Anonymous' : data.name || 'Puzzle player';
  const avatar = await loadAvatar(data.avatar, data.guest);
  const compact = data.variant === '16x9';
  const tall = data.variant === '9x16';
  const avatarSize = tall ? 168 : compact ? 96 : 116;
  const scoreSize = tall ? 120 : compact ? 60 : 80;
  const totalSize = tall ? 104 : compact ? 54 : 72;
  const scoreLabelSize = tall ? 30 : 22;
  const cardPadding = tall ? '38px 32px' : compact ? '18px 24px' : '26px 32px';

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: tall ? 'center' : 'space-between',
        gap: tall ? 90 : 0,
        background:
          'linear-gradient(135deg, #2b2110 0%, #141922 55%, #0b0e13 100%)',
        color: '#eef2f7',
        fontFamily: 'Poppins',
        padding: tall ? 120 : compact ? 70 : 90,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            display: 'flex',
            fontSize: tall ? 34 : compact ? 26 : 30,
            fontWeight: 700,
            letterSpacing: tall ? 9 : 6,
            textTransform: 'uppercase',
            color: '#f5b83d',
          }}
        >
          Weekly puzzle
        </div>
        <div
          style={{
            display: 'flex',
            marginTop: tall ? 34 : compact ? 18 : 30,
            fontSize: tall ? 104 : compact ? 62 : 78,
            fontWeight: 700,
            lineHeight: 1.1,
            maxWidth: 1300,
          }}
        >
          {SHARE_TITLE}
        </div>
      </div>

      <div
        style={{ display: 'flex', alignItems: 'center', gap: tall ? 34 : 26 }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={avatar}
          alt=""
          width={avatarSize}
          height={avatarSize}
          style={{
            width: avatarSize,
            height: avatarSize,
            borderRadius: avatarSize / 2,
            border: '4px solid rgba(245,184,61,0.6)',
            objectFit: 'cover',
          }}
        />
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div
            style={{
              display: 'flex',
              fontSize: tall ? 52 : 36,
              fontWeight: 700,
            }}
          >
            {name}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: tall ? 30 : 22,
              color: '#9aa8ba',
            }}
          >
            {data.guest ? 'Guest player' : 'Puzzle player'}
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            marginLeft: 'auto',
            alignItems: 'flex-end',
          }}
        >
          <div
            style={{
              display: 'flex',
              fontSize: tall ? 40 : 28,
              fontWeight: 700,
              color: '#f5b83d',
            }}
          >
            {SITE_NAME}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: tall ? 28 : 20,
              color: '#64748e',
            }}
          >
            {SITE_HOST}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: tall ? 32 : 24 }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            alignItems: 'center',
            background: 'rgba(0,0,0,0.3)',
            border: '1px solid rgba(245,184,61,0.35)',
            borderRadius: tall ? 32 : 22,
            padding: cardPadding,
          }}
        >
          <div
            style={{
              display: 'flex',
              fontSize: scoreSize,
              fontWeight: 700,
              color: '#f5b83d',
              lineHeight: 1,
            }}
          >
            {data.points}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: scoreLabelSize,
              color: '#9aa8ba',
              marginTop: 10,
            }}
          >
            points · Puzzle #{data.puzzleNumber}
          </div>
        </div>

        {!data.guest && data.total !== null ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              flex: 1,
              alignItems: 'center',
              background: 'rgba(0,0,0,0.22)',
              border: '1px solid rgba(148,163,184,0.25)',
              borderRadius: tall ? 32 : 22,
              padding: cardPadding,
            }}
          >
            <div
              style={{
                display: 'flex',
                fontSize: totalSize,
                fontWeight: 700,
                color: '#eef2f7',
                lineHeight: 1,
              }}
            >
              {data.total.toLocaleString('en-US')}
            </div>
            <div
              style={{
                display: 'flex',
                fontSize: scoreLabelSize,
                color: '#64748e',
                marginTop: 10,
              }}
            >
              total puzzle points
            </div>
          </div>
        ) : null}
      </div>

      {!data.guest && data.watchedHours !== null ? (
        <div
          style={{
            display: 'flex',
            fontSize: tall ? 30 : 20,
            color: '#64748e',
          }}
        >
          I&apos;ve watched ≈ {data.watchedHours.toLocaleString('en-US')} hours
          so far
        </div>
      ) : null}
    </div>,
    {
      width,
      height,
      fonts: [
        { name: 'Poppins', data: regular, weight: 400, style: 'normal' },
        { name: 'Poppins', data: bold, weight: 700, style: 'normal' },
      ],
      headers: {
        'Cache-Control': 'public, max-age=300',
      },
    },
  );
}
