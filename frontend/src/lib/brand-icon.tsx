import { ImageResponse } from 'next/og';

/**
 * EndWrap app icons, generated as PNG by code (next/og) instead of
 * committed binary files: the E1 mark on a graphite tile, so it stays
 * legible on light browser chrome and home screens at 16px. The tile
 * is rounded for favicons; apple/maskable icons are full-bleed (the
 * platform applies its own mask) with the mark inside the safe zone.
 */
export function brandIcon(
  size: number,
  {
    rounded = false,
    paddingRatio = 0.14,
  }: { rounded?: boolean; paddingRatio?: number } = {},
): ImageResponse {
  const mark = Math.round(size * (1 - paddingRatio * 2));

  return new ImageResponse(
    <div
      style={{
        width: size,
        height: size,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#141817',
        borderRadius: rounded ? Math.round(size * 0.22) : 0,
      }}
    >
      <svg
        viewBox="0 0 100 100"
        width={mark}
        height={mark}
        style={{ width: mark, height: mark }}
      >
        <path
          transform="matrix(0.10256 0 0 -0.10256 8.34 86)"
          d="M233 565V423H462V291H233V137H492V0H62V702H492V565Z"
          fill="#D7DEE2"
        />
        <circle cx="74.8" cy="78" r="10.5" fill="#3ECF8E" />
      </svg>
    </div>,
    { width: size, height: size },
  );
}
