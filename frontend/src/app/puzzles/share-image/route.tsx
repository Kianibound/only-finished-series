import { ImageResponse } from 'next/og';
import { loadOgAvatar, loadOgFonts } from '@/lib/og-image';
import {
  parseShareParams,
  SHARE_VARIANTS,
  SITE_HOST,
  SITE_NAME,
  shareHeadline,
} from '@/lib/puzzle-share';

const TOTAL_GUESSES = 5;

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const data = parseShareParams(url.searchParams);
  const { width, height } = SHARE_VARIANTS[data.variant];
  const { regular, bold } = await loadOgFonts();

  const name = data.guest ? 'Anonymous' : data.name || 'Puzzle player';
  const avatar = await loadOgAvatar(data.avatar, data.guest);
  const compact = data.variant === '16x9';
  const tall = data.variant === '9x16';
  const avatarSize = tall ? 180 : compact ? 112 : 128;
  const scoreSize = tall ? 140 : compact ? 96 : 108;
  const totalSize = tall ? 124 : compact ? 84 : 92;
  const scoreLabelSize = tall ? 34 : 26;
  const cardPadding = tall ? '40px 36px' : compact ? '26px 32px' : '28px 32px';
  const layoutGap = tall ? 88 : compact ? 40 : 44;
  const canvasPadding = tall ? 110 : compact ? 64 : 80;
  const eyebrowSize = tall ? 38 : compact ? 30 : 32;
  const titleSize = tall ? 104 : compact ? 68 : 80;
  const titleMarginTop = tall ? 36 : compact ? 22 : 24;
  const nameSize = tall ? 56 : compact ? 46 : 44;
  const roleSize = tall ? 32 : 26;
  const siteSize = tall ? 44 : compact ? 30 : 32;
  const hostSize = tall ? 30 : 22;
  const inviteSize = tall ? 36 : compact ? 24 : 26;
  const pathCircle = tall ? 96 : compact ? 64 : 76;
  const pathNumberSize = Math.round(pathCircle * 0.42);
  const checkWidth = Math.round(pathCircle * 0.46);
  const checkHeight = Math.round(pathCircle * 0.26);
  const checkThickness = Math.max(4, Math.round(pathCircle * 0.09));

  const steps = Array.from({ length: TOTAL_GUESSES }, (_, index) => {
    const guess = index + 1;
    return {
      guess,
      isSolved: data.solvedOn !== null && guess === data.solvedOn,
      isMissed: data.solvedOn === null || guess < data.solvedOn,
      connectorDone: data.solvedOn !== null && guess < data.solvedOn,
    };
  });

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
          {shareHeadline(data.solvedOn)}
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
      </div>

      <div style={{ display: 'flex', alignItems: 'center' }}>
        {steps.map((step, index) => (
          <div
            key={step.guess}
            style={{
              display: 'flex',
              flex: index < TOTAL_GUESSES - 1 ? 1 : 0,
              alignItems: 'center',
            }}
          >
            <div
              style={{
                display: 'flex',
                width: pathCircle,
                height: pathCircle,
                borderRadius: pathCircle / 2,
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                background: step.isSolved
                  ? '#10b981'
                  : step.isMissed
                    ? '#27272a'
                    : 'transparent',
                border:
                  step.isSolved || step.isMissed ? 'none' : '2px solid #3f3f46',
              }}
            >
              {step.isSolved ? (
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
                    fontSize: pathNumberSize,
                    fontWeight: 700,
                    color: step.isMissed ? '#fca5a5' : '#71717a',
                  }}
                >
                  {step.isMissed ? '×' : step.guess}
                </div>
              )}
            </div>
            {index < TOTAL_GUESSES - 1 ? (
              <div
                style={{
                  flex: 1,
                  height: 4,
                  background: step.connectorDone
                    ? 'rgba(16,185,129,0.7)'
                    : '#27272a',
                }}
              />
            ) : null}
          </div>
        ))}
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

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTop: '1px solid rgba(148,163,184,0.25)',
          paddingTop: tall ? 28 : 18,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column' }}>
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
        <div
          style={{
            display: 'flex',
            fontSize: inviteSize,
            fontWeight: 700,
            color: '#eef2f7',
          }}
        >
          Can you crack it? Play this week&apos;s puzzle
        </div>
      </div>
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
