/**
 * Spotlight-iris page transition (V1 identity pass).
 *
 * Callers ask for a transitioned navigation; the overlay mounted in the
 * root layout claims the request by calling preventDefault() on the event.
 * When nothing claims it (overlay not mounted, SSR, tests), the caller's
 * fallback runs immediately, so navigation can never be blocked by the
 * animation.
 */
export interface PageTransitionRequest {
  href: string;
  /** Destination title shown while the iris opens. */
  title: string;
  /** TMDB backdrop path (landscape) revealed by the iris; never a poster. */
  backdropPath: string | null;
  /** Click origin as viewport percentages (0-100). */
  originX: number;
  originY: number;
}

export const PAGE_TRANSITION_EVENT = 'ofs:page-transition';

export function navigateWithTransition(
  request: PageTransitionRequest,
  fallback: () => void,
): void {
  if (typeof window === 'undefined') {
    fallback();
    return;
  }

  const event = new CustomEvent<PageTransitionRequest>(PAGE_TRANSITION_EVENT, {
    detail: request,
    cancelable: true,
  });
  const claimed = !window.dispatchEvent(event);

  if (!claimed) {
    fallback();
  }
}

/** Viewport-percentage origin for a click, clamped inside the screen. */
export function transitionOrigin(event: { clientX: number; clientY: number }): {
  originX: number;
  originY: number;
} {
  if (typeof window === 'undefined' || window.innerWidth === 0) {
    return { originX: 50, originY: 50 };
  }

  return {
    originX: Math.min(
      96,
      Math.max(4, (event.clientX / window.innerWidth) * 100),
    ),
    originY: Math.min(
      94,
      Math.max(6, (event.clientY / window.innerHeight) * 100),
    ),
  };
}
