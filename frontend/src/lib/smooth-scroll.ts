/**
 * Controlled smooth scrolling to an in-page target.
 *
 * Native `scrollIntoView({ behavior: 'smooth' })` gives no control over
 * duration (long jumps can feel sluggish or abrupt depending on the
 * browser), so this animates `window.scrollTo` over ~650ms with an
 * ease-in-out curve. The target's CSS `scroll-margin-top` is honoured,
 * so sections sitting under the sticky header land below it — set that
 * margin on the target (e.g. `scroll-mt-24`), not here.
 *
 * Reduced motion: jumps instantly. Focus: after scrolling, focus moves
 * to the target (tabIndex -1, preventScroll) so keyboard and screen
 * reader users continue from the section they asked for. Any wheel,
 * touch or key press during the animation cancels it immediately —
 * the user always wins over the animation.
 *
 * Usage (e.g. a "See episode ratings" button):
 *   import { scrollToElementById } from '@/lib/smooth-scroll';
 *   <button type="button" onClick={() => scrollToElementById('episode-ratings')}>
 */

const DEFAULT_DURATION_MS = 650;

function easeInOutCubic(progress: number): number {
  return progress < 0.5
    ? 4 * progress * progress * progress
    : 1 - Math.pow(-2 * progress + 2, 3) / 2;
}

function focusTarget(target: HTMLElement): void {
  if (!target.hasAttribute('tabindex')) {
    target.setAttribute('tabindex', '-1');
  }
  target.focus({ preventScroll: true });
}

export function scrollToElement(
  target: HTMLElement,
  options?: { durationMs?: number },
): void {
  const scrollMarginTop =
    Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  const destination = Math.max(
    0,
    target.getBoundingClientRect().top + window.scrollY - scrollMarginTop,
  );
  const start = window.scrollY;
  const distance = destination - start;
  const reduceMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  ).matches;

  if (reduceMotion || Math.abs(distance) < 4) {
    window.scrollTo(0, destination);
    focusTarget(target);
    return;
  }

  const duration = options?.durationMs ?? DEFAULT_DURATION_MS;
  let frame = 0;
  let startTime: number | null = null;

  const cancelEvents = ['wheel', 'touchstart', 'keydown'] as const;
  function cleanup() {
    window.cancelAnimationFrame(frame);
    for (const eventName of cancelEvents) {
      window.removeEventListener(eventName, cancel);
    }
  }
  function cancel() {
    cleanup();
  }
  for (const eventName of cancelEvents) {
    window.addEventListener(eventName, cancel, { passive: true });
  }

  function step(now: number) {
    if (startTime === null) {
      startTime = now;
    }
    const progress = Math.min(1, (now - startTime) / duration);
    window.scrollTo(0, start + distance * easeInOutCubic(progress));
    if (progress < 1) {
      frame = window.requestAnimationFrame(step);
    } else {
      cleanup();
      focusTarget(target);
    }
  }
  frame = window.requestAnimationFrame(step);
}

/** Scroll to the element with this id; no-op if it is not on the page. */
export function scrollToElementById(
  id: string,
  options?: { durationMs?: number },
): void {
  const target = document.getElementById(id);
  if (target) {
    scrollToElement(target, options);
  }
}
