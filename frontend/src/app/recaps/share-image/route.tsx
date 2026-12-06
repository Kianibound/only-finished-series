import { ImageResponse } from 'next/og';
import { loadOgAvatar, loadOgFonts } from '@/lib/og-image';
import { parseRecapShareParams } from '@/lib/recap-share';
import { SHARE_VARIANTS, SITE_NAME } from '@/lib/puzzle-share';
import { getSiteHost } from '@/lib/site-url';

// Sizes per variant, tuned so the content fills each canvas. The old sizes
// were built for a much smaller canvas, so the 16:9 card in particular
// rendered tiny with huge empty gaps (its content was ~324px tall in a
// 900px canvas). 16:9 is now a horizontal two-column layout; 1:1 uses a
// 2x2 stat grid; 9:16 keeps the vertical stack, scaled up.
const SIZES = {
  '1x1': {
    pad: 80,
    label: 34,
    title: 112,
    titleGap: 32,
    avatar: 160,
    name: 52,
    role: 32,
    site: 32,
    host: 24,
    big: 132,
    small: 34,
    meta: 54,
    longest: 34,
    statGap: 48,
  },
  '16x9': {
    pad: 72,
    label: 32,
    title: 96,
    titleGap: 24,
    avatar: 180,
    name: 64,
    role: 34,
    site: 36,
    host: 26,
    big: 140,
    small: 34,
    meta: 60,
    longest: 34,
    statGap: 56,
  },
  '9x16': {
    pad: 110,
    label: 38,
    title: 140,
    titleGap: 40,
    avatar: 210,
    name: 72,
    role: 42,
    site: 44,
    host: 30,
    big: 170,
    small: 40,
    meta: 76,
    longest: 40,
    statGap: 72,
  },
} as const;

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const data = parseRecapShareParams(url.searchParams);
  const { width, height } = SHARE_VARIANTS[data.variant];
  const { regular, bold } = await loadOgFonts();
  const avatar = await loadOgAvatar(data.avatar, false);
  const wide = data.variant === '16x9';
  const s = SIZES[data.variant];
  const siteHost = getSiteHost();

  function statCell(
    kind: 'big' | 'meta',
    value: string,
    label: string,
    color: string,
  ) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          minWidth: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            fontSize: kind === 'big' ? s.big : s.meta,
            fontWeight: 700,
            lineHeight: kind === 'big' ? 1 : 1.15,
            color,
          }}
        >
          {value}
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: s.small,
            color: '#9aa8ba',
            marginTop: 10,
          }}
        >
          {label}
        </div>
      </div>
    );
  }

  const header = (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div
        style={{
          display: 'flex',
          fontSize: s.label,
          fontWeight: 700,
          letterSpacing: 6,
          textTransform: 'uppercase',
          color: '#f5b83d',
        }}
      >
        Watching recap
      </div>
      <div
        style={{
          display: 'flex',
          marginTop: s.titleGap,
          fontSize: s.title,
          fontWeight: 700,
          lineHeight: 1.1,
        }}
      >
        My {data.periodLabel}
      </div>
    </div>
  );

  const siteBlock = (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        marginLeft: 'auto',
        alignItems: 'flex-end',
        flexShrink: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          fontSize: s.site,
          fontWeight: 700,
          color: '#f5b83d',
        }}
      >
        {SITE_NAME}
      </div>
      <div
        style={{
          display: 'flex',
          fontSize: s.host,
          color: '#64748e',
        }}
      >
        {siteHost}
      </div>
    </div>
  );

  const avatarRow = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={avatar}
        alt=""
        width={s.avatar}
        height={s.avatar}
        style={{
          width: s.avatar,
          height: s.avatar,
          borderRadius: s.avatar / 2,
          border: '4px solid rgba(245,184,61,0.6)',
          objectFit: 'cover',
        }}
      />
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            display: 'flex',
            fontSize: s.name,
            fontWeight: 700,
          }}
        >
          {data.name}
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: s.role,
            color: '#9aa8ba',
          }}
        >
          Watching recap
        </div>
      </div>
      {siteBlock}
    </div>
  );

  const statsGrid = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: s.statGap }}>
      <div style={{ display: 'flex', gap: s.statGap }}>
        {statCell(
          'big',
          String(data.seriesCount),
          'series finished',
          '#f5b83d',
        )}
        {statCell('big', `≈ ${data.hours}`, 'hours watched', '#2fbf71')}
      </div>
      <div style={{ display: 'flex', gap: s.statGap }}>
        {statCell('meta', data.genre ?? '—', 'top genre', '#eef2f7')}
        {statCell('meta', data.network ?? '—', 'top network', '#eef2f7')}
      </div>
    </div>
  );

  const statsList = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: s.statGap }}>
      {statCell('big', String(data.seriesCount), 'series finished', '#f5b83d')}
      {statCell('big', `≈ ${data.hours}`, 'hours watched', '#2fbf71')}
      {statCell('meta', data.genre ?? '—', 'top genre', '#eef2f7')}
      {statCell('meta', data.network ?? '—', 'top network', '#eef2f7')}
    </div>
  );

  const longest =
    data.longestHours !== null ? (
      <div
        style={{
          display: 'flex',
          fontSize: s.longest,
          color: '#9aa8ba',
        }}
      >
        Longest watch: ≈ {data.longestHours} hours
      </div>
    ) : null;

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background:
          'linear-gradient(135deg, #2b2110 0%, #141922 55%, #0b2b1c 100%)',
        color: '#eef2f7',
        fontFamily: 'Poppins',
        padding: s.pad,
      }}
    >
      {wide ? (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
            }}
          >
            {header}
            {siteBlock}
          </div>
          <div
            style={{
              display: 'flex',
              flex: 1,
              alignItems: 'center',
              gap: 64,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 20,
                flexShrink: 0,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={avatar}
                alt=""
                width={s.avatar}
                height={s.avatar}
                style={{
                  width: s.avatar,
                  height: s.avatar,
                  borderRadius: s.avatar / 2,
                  border: '4px solid rgba(245,184,61,0.6)',
                  objectFit: 'cover',
                }}
              />
              <div
                style={{
                  display: 'flex',
                  fontSize: s.name,
                  fontWeight: 700,
                }}
              >
                {data.name}
              </div>
              <div
                style={{
                  display: 'flex',
                  fontSize: s.role,
                  color: '#9aa8ba',
                }}
              >
                Watching recap
              </div>
            </div>
            <div style={{ display: 'flex', flex: 1 }}>{statsGrid}</div>
          </div>
          {longest}
        </>
      ) : (
        <>
          {header}
          {avatarRow}
          {data.variant === '1x1' ? statsGrid : statsList}
          {longest}
        </>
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
