import { ImageResponse } from 'next/og';
import { loadOgAvatar, loadOgFonts } from '@/lib/og-image';
import {
  guessTrail,
  parseShareParams,
  SHARE_VARIANTS,
  SITE_HOST,
  SITE_NAME,
  shareHeadline,
} from '@/lib/puzzle-share';

const TOTAL_GUESSES = 5;

// Sizes per variant. 1:1 and 9:16 are tall, so they use a vertical stack.
// 16:9 is wide and short (1600x900), so it uses a horizontal two-column
// layout (info on the left, guess trail on the right) with much bigger
// fonts — a vertical stack in that canvas squeezes everything tiny.
const SIZES = {
  '1x1': {
    pad: 48,
    logo: 72,
    wordmark: 44,
    week: 32,
    avatar: 96,
    name: 44,
    role: 30,
    headline: 46,
    circle: 56,
    num: 26,
    guessText: 38,
    rowGap: 18,
    scoreNum: 56,
    scoreLabel: 22,
    bannerText: 32,
    pill: 28,
    gap: 22,
  },
  '16x9': {
    pad: 64,
    logo: 72,
    wordmark: 42,
    week: 30,
    avatar: 128,
    name: 54,
    role: 32,
    headline: 56,
    circle: 72,
    num: 32,
    guessText: 38,
    rowGap: 24,
    scoreNum: 72,
    scoreLabel: 24,
    bannerText: 36,
    pill: 30,
    gap: 32,
  },
  '9x16': {
    pad: 64,
    logo: 110,
    wordmark: 64,
    week: 44,
    avatar: 150,
    name: 64,
    role: 42,
    headline: 66,
    circle: 88,
    num: 38,
    guessText: 54,
    rowGap: 36,
    scoreNum: 84,
    scoreLabel: 30,
    bannerText: 42,
    pill: 38,
    gap: 40,
  },
} as const;

// Width of the guess-trail column in the 16:9 two-column layout. The
// longest trail row ("Guess 1 — miss, hint 1 opens") needs ~640px at the
// 16:9 guessText size; 700 leaves slack so it never wraps.
const WIDE_TRAIL_WIDTH = 700;
const WIDE_COLUMN_GAP = 56;

// The real site logo (frontend/public/logo.svg, the retro TV) as inline SVG
// — satori renders it directly, so the OG image needs no raster asset.
function LogoMark({ size }: { size: number }) {
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      style={{ width: size, height: size, flexShrink: 0 }}
    >
      <line
        x1="26"
        y1="16"
        x2="17"
        y2="5"
        stroke="#10b981"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <line
        x1="38"
        y1="16"
        x2="47"
        y2="5"
        stroke="#10b981"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <circle cx="17" cy="5" r="2.2" fill="#10b981" />
      <circle cx="47" cy="5" r="2.2" fill="#10b981" />
      <rect
        x="8"
        y="16"
        width="48"
        height="32"
        rx="9"
        fill="none"
        stroke="#10b981"
        strokeWidth="5"
      />
      <path
        d="M20 32 L28 40 L46 23"
        fill="none"
        stroke="#ffffff"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line
        x1="32"
        y1="48"
        x2="32"
        y2="54"
        stroke="#10b981"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <line
        x1="24"
        y1="56"
        x2="40"
        y2="56"
        stroke="#10b981"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const data = parseShareParams(url.searchParams);
  const { width, height } = SHARE_VARIANTS[data.variant];
  const { regular, bold } = await loadOgFonts();

  const name = data.guest ? 'Anonymous' : data.name || 'Puzzle player';
  const displayName = data.guest ? name : data.name ? `@${data.name}` : name;
  const avatar = await loadOgAvatar(data.avatar, data.guest);
  const s = SIZES[data.variant];
  const isWide = data.variant === '16x9';
  const rows = guessTrail(data.solvedOn);

  // The trail's vertical connector: a solid line from the first circle down
  // to the solving one (or the last one on a loss), then a dashed line
  // through the guesses that were never needed.
  const step = s.circle + s.rowGap;
  const lineX = Math.round(s.circle / 2) - 1;
  const lastSolid =
    data.solvedOn !== null ? data.solvedOn - 1 : TOTAL_GUESSES - 1;
  const solidHeight = lastSolid * step;
  const dashedTop =
    Math.round(s.circle / 2) +
    (data.solvedOn !== null ? (data.solvedOn - 1) * step : 0);
  const dashedHeight =
    data.solvedOn !== null && data.solvedOn < TOTAL_GUESSES
      ? (TOTAL_GUESSES - data.solvedOn) * step
      : 0;

  const checkWidth = Math.round(s.circle * 0.44);
  const checkHeight = Math.round(s.circle * 0.24);
  const checkThickness = Math.max(3, Math.round(s.circle * 0.08));
  const wordmark = SITE_NAME.toUpperCase().split(' ');
  const boxPadding = Math.round(s.scoreNum * 0.32);
  const bannerPaddingY = Math.round(s.bannerText * 0.55);
  const bannerPaddingX = Math.round(s.bannerText * 0.75);

  const header = (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: s.pad / 3 }}>
        <LogoMark size={s.logo} />
        <div
          style={{
            display: 'flex',
            fontSize: s.wordmark,
            fontWeight: 700,
            letterSpacing: 2,
          }}
        >
          <span style={{ color: '#fafafa' }}>{`${wordmark[0] ?? ''} `}</span>
          <span style={{ color: '#f5b83d' }}>{`${wordmark[1] ?? ''} `}</span>
          <span style={{ color: '#fafafa' }}>{wordmark[2] ?? ''}</span>
        </div>
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          border: '2px solid #3f3f46',
          borderRadius: 999,
          padding: `${Math.round(s.week * 0.25)}px ${Math.round(s.week * 0.55)}px`,
          fontSize: s.week,
          fontWeight: 700,
          color: '#fafafa',
          letterSpacing: 1,
          flexShrink: 0,
        }}
      >
        WEEK {data.puzzleNumber}
      </div>
    </div>
  );

  const avatarRow = (
    <div style={{ display: 'flex', alignItems: 'center', gap: s.pad / 2.4 }}>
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
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            display: 'flex',
            fontSize: s.name,
            fontWeight: 700,
          }}
        >
          {displayName}
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: s.role,
            color: '#9aa8ba',
          }}
        >
          {data.guest ? 'Guest player' : 'Puzzle player'} · Week{' '}
          {data.puzzleNumber}
        </div>
      </div>
    </div>
  );

  const headline = (
    <div
      style={{
        display: 'flex',
        fontSize: s.headline,
        fontWeight: 700,
        lineHeight: 1.15,
      }}
    >
      {shareHeadline(data.solvedOn)}
    </div>
  );

  const trail = (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        gap: s.rowGap,
      }}
    >
      {solidHeight > 0 ? (
        <div
          style={{
            position: 'absolute',
            left: lineX,
            top: Math.round(s.circle / 2),
            width: 2,
            height: solidHeight,
            background: '#27272a',
          }}
        />
      ) : null}
      {dashedHeight > 0 ? (
        <div
          style={{
            position: 'absolute',
            left: lineX,
            top: dashedTop,
            width: 0,
            height: dashedHeight,
            borderLeft: '2px dashed #3f3f46',
          }}
        />
      ) : null}
      {rows.map((row) => (
        <div
          key={row.guess}
          style={{ display: 'flex', alignItems: 'center', gap: 16 }}
        >
          <div
            style={{
              display: 'flex',
              width: s.circle,
              height: s.circle,
              borderRadius: s.circle / 2,
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              background:
                row.kind === 'solved'
                  ? '#10b981'
                  : row.kind === 'missed'
                    ? '#27272a'
                    : 'transparent',
              border: row.kind === 'unused' ? '2px dashed #3f3f46' : 'none',
              boxShadow:
                row.kind === 'solved'
                  ? '0 0 0 8px rgba(135,169,149,0.22)'
                  : 'none',
            }}
          >
            {row.kind === 'solved' ? (
              <div
                style={{
                  width: checkWidth,
                  height: checkHeight,
                  borderLeft: `${checkThickness}px solid #fff`,
                  borderBottom: `${checkThickness}px solid #fff`,
                  transform: 'rotate(-45deg)',
                }}
              />
            ) : (
              <div
                style={{
                  display: 'flex',
                  fontSize: s.num,
                  fontWeight: 700,
                  color: row.kind === 'missed' ? '#a1a1aa' : '#52525b',
                }}
              >
                {row.guess}
              </div>
            )}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: s.guessText,
              lineHeight: 1.2,
            }}
          >
            <span
              style={{
                fontWeight: 700,
                color:
                  row.kind === 'solved'
                    ? '#fafafa'
                    : row.kind === 'missed'
                      ? '#a1a1aa'
                      : '#52525b',
              }}
            >
              {`Guess ${row.guess}`}
            </span>
            <span
              style={{
                fontWeight: row.kind === 'solved' ? 700 : 400,
                color:
                  row.kind === 'solved'
                    ? '#10b981'
                    : row.kind === 'missed'
                      ? '#71717a'
                      : '#52525b',
              }}
            >
              {` — ${row.description}`}
            </span>
          </div>
        </div>
      ))}
    </div>
  );

  const scores = (
    <div style={{ display: 'flex', gap: 16 }}>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          alignItems: 'center',
          background: '#1a1a1d',
          borderRadius: 18,
          padding: `${boxPadding}px 16px`,
        }}
      >
        <div
          style={{
            display: 'flex',
            fontSize: s.scoreNum,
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
            fontSize: s.scoreLabel,
            fontWeight: 600,
            letterSpacing: 1,
            color: '#71717a',
            marginTop: 8,
          }}
        >
          THIS WEEK
        </div>
      </div>

      {!data.guest && data.total !== null ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            alignItems: 'center',
            background: '#1a1a1d',
            borderRadius: 18,
            padding: `${boxPadding}px 16px`,
          }}
        >
          <div
            style={{
              display: 'flex',
              fontSize: s.scoreNum,
              fontWeight: 700,
              color: '#fafafa',
              lineHeight: 1,
            }}
          >
            {data.total.toLocaleString('en-US')}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: s.scoreLabel,
              fontWeight: 600,
              letterSpacing: 1,
              color: '#71717a',
              marginTop: 8,
            }}
          >
            TOTAL SCORE
          </div>
        </div>
      ) : null}
    </div>
  );

  const banner = (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 20,
        background: '#f5b83d',
        borderRadius: 20,
        padding: `${bannerPaddingY}px ${bannerPaddingX}px`,
      }}
    >
      <div
        style={{
          display: 'flex',
          flex: 1,
          fontSize: s.bannerText,
          fontWeight: 700,
          color: '#111111',
          lineHeight: 1.25,
        }}
      >
        Follow my trail — or beat it. Play the puzzle
      </div>
      <div
        style={{
          display: 'flex',
          background: '#000000',
          color: '#f5b83d',
          borderRadius: 999,
          padding: `${Math.round(s.pill * 0.35)}px ${Math.round(s.pill * 0.7)}px`,
          fontSize: s.pill,
          fontWeight: 700,
          flexShrink: 0,
        }}
      >
        {SITE_HOST}
      </div>
    </div>
  );

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: s.gap,
        background: '#0a0a0a',
        color: '#eef2f7',
        fontFamily: 'Poppins',
        padding: s.pad,
      }}
    >
      {header}
      {isWide ? (
        <div
          style={{
            display: 'flex',
            gap: WIDE_COLUMN_GAP,
            flex: 1,
            alignItems: 'center',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: s.gap,
              flex: 1,
              justifyContent: 'center',
            }}
          >
            {avatarRow}
            {headline}
            {scores}
          </div>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              width: WIDE_TRAIL_WIDTH,
              flexShrink: 0,
            }}
          >
            {trail}
          </div>
        </div>
      ) : (
        <>
          {avatarRow}
          {headline}
          {trail}
          {scores}
        </>
      )}
      {banner}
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
