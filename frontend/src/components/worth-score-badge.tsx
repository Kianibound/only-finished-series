/**
 * Shared worth-watching score visuals: the red-to-green spectrum
 * (1 deep red, 5 amber/yellow, 10 green) and the card badge. The
 * verdict ring and score buttons use the same spectrum so a score
 * means the same colour everywhere it appears.
 */
/** True only for a real, finite score. Guards every score renderer
 * against null, undefined (stale cache / older API payloads that
 * predate the field) and NaN — none of them may crash the page. */
export function isValidScore(score: unknown): score is number {
  return typeof score === 'number' && Number.isFinite(score);
}

function spectrumHue(score: number): number {
  const safe = isValidScore(score) ? Math.min(10, Math.max(0, score)) : 0;
  return ((safe - 1) / 9) * 130;
}

export function spectrumColor(score: number): string {
  return `hsl(${spectrumHue(score)} 72% 46%)`;
}

/** Lighter spectrum tint that stays readable on dark card overlays. */
export function spectrumTextColor(score: number): string {
  return `hsl(${spectrumHue(score)} 85% 78%)`;
}

interface WorthScoreBadgeProps {
  /** Blended worth-watching score; null/undefined/NaN render nothing. */
  score: number | null | undefined;
  className?: string;
  /** Prefix the number with a star (watchlist card style). */
  star?: boolean;
  /** md for roomier surfaces (Top 100 info column). */
  size?: 'sm' | 'md';
}

export function WorthScoreBadge({
  score,
  className = '',
  star = false,
  size = 'sm',
}: WorthScoreBadgeProps) {
  if (!isValidScore(score)) {
    return null;
  }

  return (
    <span
      className={`rounded-md bg-black/75 font-semibold ${
        size === 'md' ? 'px-2.5 py-1.5 text-sm' : 'px-2 py-1 text-xs'
      } ${className}`}
      style={{ color: spectrumTextColor(score) }}
      title={`Worth-watching score ${score.toFixed(1)} out of 10`}
      aria-label={`Worth-watching score ${score.toFixed(1)} out of 10`}
    >
      {star ? '★ ' : ''}
      {score.toFixed(1)}
    </span>
  );
}
