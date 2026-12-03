import { ImageResponse } from 'next/og';
import { loadOgAvatar, loadOgFonts } from '@/lib/og-image';
import { parseRecapShareParams } from '@/lib/recap-share';
import { SHARE_VARIANTS, SITE_NAME } from '@/lib/puzzle-share';
import { getSiteHost } from '@/lib/site-url';

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const data = parseRecapShareParams(url.searchParams);
  const { width, height } = SHARE_VARIANTS[data.variant];
  const { regular, bold } = await loadOgFonts();
  const avatar = await loadOgAvatar(data.avatar, false);
  const compact = data.variant === '16x9';
  const tall = data.variant === '9x16';
  const avatarSize = tall ? 150 : compact ? 90 : 110;
  const labelSize = tall ? 32 : compact ? 24 : 28;
  const titleSize = tall ? 92 : compact ? 54 : 68;
  const bigSize = tall ? 96 : compact ? 58 : 72;
  const smallSize = tall ? 30 : compact ? 20 : 24;
  const statGap = tall ? 54 : compact ? 16 : 26;
  const siteHost = getSiteHost();

  function bigStat(value: string, color: string) {
    return (
      <div
        style={{
          display: 'flex',
          fontSize: bigSize,
          fontWeight: 700,
          lineHeight: 1,
          color,
        }}
      >
        {value}
      </div>
    );
  }

  function smallStat(text: string) {
    return (
      <div
        style={{
          display: 'flex',
          fontSize: smallSize,
          color: '#9aa8ba',
          marginTop: 8,
        }}
      >
        {text}
      </div>
    );
  }

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: tall ? 'center' : 'space-between',
        gap: tall ? 80 : 0,
        background:
          'linear-gradient(135deg, #2b2110 0%, #141922 55%, #0b2b1c 100%)',
        color: '#eef2f7',
        fontFamily: 'Poppins',
        padding: tall ? 120 : compact ? 70 : 90,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            display: 'flex',
            fontSize: labelSize,
            fontWeight: 700,
            letterSpacing: tall ? 9 : 6,
            textTransform: 'uppercase',
            color: '#f5b83d',
          }}
        >
          Watching recap
        </div>
        <div
          style={{
            display: 'flex',
            marginTop: tall ? 34 : compact ? 18 : 30,
            fontSize: titleSize,
            fontWeight: 700,
            lineHeight: 1.1,
            maxWidth: 1300,
          }}
        >
          My {data.periodLabel}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: tall ? 32 : 24,
        }}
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
              fontSize: tall ? 48 : compact ? 30 : 34,
              fontWeight: 700,
            }}
          >
            {data.name}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: smallSize,
              color: '#9aa8ba',
            }}
          >
            Watching recap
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
              fontSize: tall ? 36 : compact ? 24 : 28,
              fontWeight: 700,
              color: '#f5b83d',
            }}
          >
            {SITE_NAME}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: tall ? 26 : 18,
              color: '#64748e',
            }}
          >
            {siteHost}
          </div>
        </div>
      </div>

      {compact ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'flex', gap: 30 }}>
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
              {bigStat(String(data.seriesCount), '#f5b83d')}
              {smallStat('series finished')}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
              {bigStat(`≈ ${data.hours}`, '#2fbf71')}
              {smallStat('hours watched')}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
              <div
                style={{
                  display: 'flex',
                  fontSize: 34,
                  fontWeight: 700,
                  color: '#eef2f7',
                }}
              >
                {data.genre ?? '—'}
              </div>
              {smallStat('top genre')}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
              <div
                style={{
                  display: 'flex',
                  fontSize: 34,
                  fontWeight: 700,
                  color: '#eef2f7',
                }}
              >
                {data.network ?? '—'}
              </div>
              {smallStat('top network')}
            </div>
          </div>
          {data.longestHours !== null ? (
            <div style={{ display: 'flex', fontSize: 22, color: '#9aa8ba' }}>
              Longest watch: ≈ {data.longestHours} hours
            </div>
          ) : null}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: statGap }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {bigStat(String(data.seriesCount), '#f5b83d')}
            {smallStat('series finished')}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {bigStat(`≈ ${data.hours}`, '#2fbf71')}
            {smallStat('hours watched')}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div
              style={{
                display: 'flex',
                fontSize: bigSize / 2,
                fontWeight: 700,
                color: '#eef2f7',
              }}
            >
              {data.genre ?? '—'}
            </div>
            {smallStat('top genre')}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div
              style={{
                display: 'flex',
                fontSize: bigSize / 2,
                fontWeight: 700,
                color: '#eef2f7',
              }}
            >
              {data.network ?? '—'}
            </div>
            {smallStat('top network')}
          </div>
          {data.longestHours !== null ? (
            <div
              style={{
                display: 'flex',
                fontSize: smallSize,
                color: '#9aa8ba',
              }}
            >
              Longest watch: ≈ {data.longestHours} hours
            </div>
          ) : null}
        </div>
      )}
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
