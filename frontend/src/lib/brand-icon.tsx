import { ImageResponse } from 'next/og';

/**
 * EndWrap app icons, generated as PNG by code (next/og) instead of
 * committed binary files: the original A mark on a graphite tile, so it stays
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
        <rect x="14" y="14" width="16" height="72" rx="3" fill="#D7DEE2" />
        <rect x="14" y="14" width="58" height="15" rx="3" fill="#D7DEE2" />
        <rect x="14" y="43" width="44" height="14" rx="3" fill="#D7DEE2" />
        <rect x="14" y="71" width="40" height="15" rx="3" fill="#D7DEE2" />
        <circle cx="72" cy="78" r="11" fill="#3ECF8E" />
      </svg>
    </div>,
    { width: size, height: size },
  );
}
