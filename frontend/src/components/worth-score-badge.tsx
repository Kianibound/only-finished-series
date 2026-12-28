/**
 * Shared worth-watching score visuals: the red-to-green spectrum
 * (1 deep red, 5 amber/yellow, 10 green) and the card badge. The
 * verdict ring and score buttons use the same spectrum so a score
 * means the same colour everywhere it appears.
 */
export function spectrumColor(score: number): string {
  const hue = ((score - 1) / 9) * 130;
  return `hsl(${hue} 72% 46%)`;
}

/** Lighter spectrum tint that stays readable on dark card overlays. */
export function spectrumTextColor(score: number): string {
  const hue = ((score - 1) / 9) * 130;
  return `hsl(${hue} 85% 78%)`;
}

interface WorthScoreBadgeProps {
  /** Blended worth-watching score; null renders nothing. */
  score: number | null;
  className?: string;
  /** Prefix the number with a star (watchlist card style). */
  star?: boolean;
}

export function WorthScoreBadge({
  score,
  className = '',
  star = false,
}: WorthScoreBadgeProps) {
  if (score === null) {
    return null;
  }

  return (
    <span
      className={`rounded-md bg-black/75 px-2 py-1 text-xs font-semibold ${className}`}
      style={{ color: spectrumTextColor(score) }}
      title={`Worth-watching score ${score.toFixed(1)} out of 10`}
      aria-label={`Worth-watching score ${score.toFixed(1)} out of 10`}
    >
      {star ? '★ ' : ''}
      {score.toFixed(1)}
    </span>
  );
}
