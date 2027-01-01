'use client';

import { WatchedButton } from '@/components/watched-button';

/**
 * Detail-page watched button: one click marks watched, exactly like
 * the cards. No ending-vote prompt follows — the ending vote lives
 * only behind its own "Your ending vote" button in the insights
 * strip, so marking watched stays a single quick action. The
 * optional "when did you watch it?" popover still appears after
 * marking (dismissible, never gates the mark) because the
 * just/before distinction feeds recaps and the watch goal.
 */
export function DetailWatchedButton({ tmdbId }: { tmdbId: number }) {
  return <WatchedButton tmdbId={tmdbId} variant="detail" showFlag={false} />;
}
