import { ImageResponse } from 'next/og';
import { loadOgAvatar, loadOgFonts } from '@/lib/og-image';
import {
  parseShareParams,
  SHARE_VARIANTS,
  SHARE_TITLE,
  SITE_HOST,
  SITE_NAME,
} from '@/lib/puzzle-share';

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const data = parseShareParams(url.searchParams);
  const { width, height } = SHARE_VARIANTS[data.variant];
  const { regular, bold } = await loadOgFonts();

  const name = data.guest ? 'Anonymous' : data.name || 'Puzzle player';
  const avatar = await loadOgAvatar(data.avatar, data.guest);
  const compact = data.variant === '16x9';
  const tall = data.variant === '9x16';
  const avatarSize = tall ? 190 : compact ? 128 : 136;
  const scoreSize = tall ? 150 : compact ? 104 : 116;
  const totalSize = tall ? 132 : compact ? 92 : 100;
  const scoreLabelSize = tall ? 34 : 26;
  const cardPadding = tall ? '40px 36px' : compact ? '26px 32px' : '28px 32px';
  const layoutGap = tall ? 100 : compact ? 48 : 52;
  const canvasPadding = tall ? 110 : compact ? 64 : 80;
  const eyebrowSize = tall ? 38 : compact ? 30 : 32;
  const titleSize = tall ? 110 : compact ? 84 : 92;
  const titleMarginTop = tall ? 36 : compact ? 22 : 24;
  const nameSize = tall ? 56 : compact ? 46 : 44;
  const roleSize = tall ? 32 : 26;
  const siteSize = tall ? 44 : 32;
  const hostSize = tall ? 30 : 22;
  const watchedSize = tall ? 32 : 24;

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: layoutGap,
        background:
          'linear-gradient(135deg, #2b2110 0%, #141922 55%, #0b0e13 100%)',
        color: '#eef2f7',
        fontFamily: 'Poppins',
        padding: canvasPadding,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            display: 'flex',
            fontSize: eyebrowSize,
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
            marginTop: titleMarginTop,
            fontSize: titleSize,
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
              fontSize: nameSize,
              fontWeight: 700,
            }}
          >
            {name}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: roleSize,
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
              fontSize: siteSize,
              fontWeight: 700,
              color: '#f5b83d',
            }}
          >
            {SITE_NAME}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: hostSize,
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
            fontSize: watchedSize,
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
