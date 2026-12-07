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
//
// Layout rule (ticket 124): the satori version bundled with next/og does NOT
// shrink text inside flex rows — a text column without a width cap keeps its
// full single-line width and pushes its siblings off the canvas (the site
// name was clipped, the "Longest watch" line ended up overlapping it at the
// top-right, and in 1:1/9:16 almost everything was off-canvas). So every
// text block in a flex row is either a plain block div inside a
// flex:1 + minWidth:0 column (so it wraps within a known width), or sits in
// a fixed-width column. Text divs are plain blocks, not display:flex: text
// that is a direct child of a flex container does not wrap in this renderer.
// 9:16 keeps the same 1080px width as 1:1, so its avatar row uses 1:1-like
// sizes — the scaled-up avatar + name + site name cannot fit in one row.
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
    meta: 48,
    longest: 34,
    statGap: 48,
  },
  '16x9': {
    pad: 72,
    label: 32,
    title: 88,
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
    title: 112,
    titleGap: 40,
    avatar: 160,
    name: 52,
    role: 30,
    site: 32,
    host: 24,
    big: 170,
    small: 40,
    meta: 68,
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

  // Explicit stat-cell width (ticket 124): a flex:1 cell collapses to ~0 in
  // this renderer and paints on top of its siblings (the big numbers and the
  // genre/network overlapped each other). All sizes here are known constants,
  // so the width is computed instead of flexed: the 16:9 stats area is what
  // is left after the fixed 400px avatar column and the 64px gap; 1:1 uses
  // the full content width; 9:16 list cells are full-width.
  const contentW = width - s.pad * 2;
  const statsW = wide ? contentW - 400 - 64 : contentW;
  const cellW = data.variant === '9x16' ? statsW : (statsW - s.statGap) / 2;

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
          width: cellW,
          flexShrink: 0,
        }}
      >
        {/* Plain block divs, not display:flex: text in a flex container does
            not wrap in this renderer, so long values (e.g. "Sci-Fi & Fantasy")
            overflowed their cell and were clipped at the canvas edge. */}
        <div
          style={{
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
          marginTop: s.titleGap,
          fontSize: s.title,
          fontWeight: 700,
          lineHeight: 1.1,
        }}
      >
        {/* Single string child: this satori version throws for a div with
            more than one child and no explicit display:flex, and text inside
            a flex div does not wrap — so the title is one template string in
            a plain block div, which wraps. */}
        {`My ${data.periodLabel}`}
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
          fontSize: s.site,
          fontWeight: 700,
          color: '#f5b83d',
        }}
      >
        {SITE_NAME}
      </div>
      <div
        style={{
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
          flexShrink: 0,
        }}
      />
      {/* flex:1 + minWidth:0: the name column takes what is left after the
          avatar and the site block, and the name wraps inside it. Without
          this the column kept its full single-line width and pushed the site
          block off the canvas (ticket 124). */}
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
            fontSize: s.name,
            fontWeight: 700,
          }}
        >
          {data.name}
        </div>
        <div
          style={{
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
          fontSize: s.longest,
          color: '#9aa8ba',
        }}
      >
        {/* Single string child, same reason as the title above: multiple
            text children without display:flex throw in this renderer. */}
        {`Longest watch: ≈ ${data.longestHours} hours`}
      </div>
    ) : null;

  const headerRow = (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
      }}
    >
      {/* The header takes what is left after the site block, so the
          title wraps inside it instead of pushing the site block off
          the canvas. A plain flex:1 on `header` itself would also
          stretch it vertically in the non-wide layout, so the wrapper
          carries the flex here. */}
      <div style={{ display: 'flex', flex: 1, minWidth: 0 }}>{header}</div>
      {siteBlock}
    </div>
  );

  const middleRow = (
    <div
      style={{
        display: 'flex',
        flex: 1,
        alignItems: 'center',
        gap: 64,
      }}
    >
      {/* Fixed-width avatar column: its width is capped so a long name
          cannot squeeze the stats column (the name wraps inside it). */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: 20,
          flexShrink: 0,
          width: 400,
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
            flexShrink: 0,
          }}
        />
        <div
          style={{
            fontSize: s.name,
            fontWeight: 700,
          }}
        >
          {data.name}
        </div>
        <div
          style={{
            fontSize: s.role,
            color: '#9aa8ba',
          }}
        >
          Watching recap
        </div>
      </div>
      <div style={{ display: 'flex', flex: 1, minWidth: 0 }}>{statsGrid}</div>
    </div>
  );

  // No fragments anywhere in the returned tree: the satori version bundled
  // with next/og lays a fragment's children out as a row, ignoring the
  // parent's column direction — that is what put "Longest watch" at the
  // top-right overlapping the site name and pushed the stats off the canvas.
  // Both branches return their children directly.
  if (wide) {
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
        {headerRow}
        {middleRow}
        {longest}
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
      {header}
      {avatarRow}
      {data.variant === '1x1' ? statsGrid : statsList}
      {longest}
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
