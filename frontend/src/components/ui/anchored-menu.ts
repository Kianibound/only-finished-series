'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { CSSProperties, RefObject } from 'react';

export interface AnchoredMenuOptions {
  /** Menu width: match the anchor, or a fixed pixel width. */
  width?: 'anchor' | number;
  /** Never narrower than this (still clamped to the viewport). */
  minWidth?: number;
  /** Tallest the menu may grow; longer content scrolls inside it. */
  maxHeight?: number;
  /** Gap between the anchor and the menu. */
  gap?: number;
  /**
   * Horizontal alignment for below/above placement: 'start' aligns
   * left edges, 'end' aligns right edges (for anchors at the right
   * edge of a card, so the menu grows leftwards over the card
   * instead of spilling past it). Still clamped to the viewport.
   */
  align?: 'start' | 'end';
  /**
   * 'left' opens beside the anchor (top edges aligned, clamped
   * vertically) when there is room — for icon buttons whose key
   * content sits directly below them (score, title), which a
   * below-placement would cover. Falls back to below/above when
   * the left side is too narrow (small screens).
   */
  preferSide?: 'below' | 'left';
}

export interface AnchoredMenu<T extends HTMLElement = HTMLDivElement> {
  menuRef: RefObject<T | null>;
  /** Fixed-position style for the portalled menu element. */
  style: CSSProperties;
  placement: 'below' | 'above' | 'left';
}

/** Distance kept between the menu and every viewport edge. */
const VIEWPORT_MARGIN = 8;
/** Above the sticky header (z-60), footer (z-40) and modals (z-50). */
const MENU_Z_INDEX = 90;

interface MenuPosition {
  left: number;
  width: number;
  maxHeight: number;
  placement: 'below' | 'above' | 'left';
  top?: number;
  bottom?: number;
}

/**
 * Positioning for menus that render in a portal at document.body.
 *
 * Filter panels live inside section wrappers that create their own
 * stacking contexts (isolate / transform / content-visibility), so an
 * absolutely positioned menu inside the panel can never paint above
 * the sections that follow it — no z-index inside the wrapper helps.
 * A body portal with fixed positioning escapes every ancestor
 * stacking context and overflow clip. The menu is measured against
 * the anchor, flipped above it when there is not enough room below,
 * clamped inside the viewport horizontally, capped in height with
 * internal scrolling, and kept glued to the anchor on scroll/resize.
 */
export function useAnchoredMenu<T extends HTMLElement = HTMLDivElement>(
  open: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  options: AnchoredMenuOptions = {},
): AnchoredMenu<T> {
  const {
    width = 'anchor',
    minWidth = 0,
    maxHeight = 320,
    gap = 8,
    align = 'start',
    preferSide = 'below',
  } = options;
  const menuRef = useRef<T | null>(null);
  const [position, setPosition] = useState<MenuPosition | null>(null);

  const measure = useCallback(() => {
    const anchor = anchorRef.current;

    if (!anchor) {
      return;
    }

    const rect = anchor.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const menuWidth = Math.min(
      Math.max(width === 'anchor' ? rect.width : width, minWidth),
      viewportWidth - VIEWPORT_MARGIN * 2,
    );
    const spaceBelow = viewportHeight - rect.bottom - gap - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - gap - VIEWPORT_MARGIN;
    const spaceLeft = rect.left - gap - VIEWPORT_MARGIN;

    // Beside the anchor when asked for and it fits: top edges
    // aligned, then clamped so the whole menu stays on screen.
    if (preferSide === 'left' && spaceLeft >= menuWidth) {
      const cappedHeight = Math.min(
        maxHeight,
        viewportHeight - VIEWPORT_MARGIN * 2,
      );
      setPosition({
        left: rect.left - gap - menuWidth,
        width: menuWidth,
        maxHeight: Math.max(96, cappedHeight),
        placement: 'left',
        top: Math.max(
          VIEWPORT_MARGIN,
          Math.min(rect.top, viewportHeight - VIEWPORT_MARGIN - cappedHeight),
        ),
      });
      return;
    }

    const alignedLeft = align === 'end' ? rect.right - menuWidth : rect.left;
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(alignedLeft, viewportWidth - VIEWPORT_MARGIN - menuWidth),
    );
    // Flip only when the menu would not fit below and above is roomier.
    const placement =
      spaceBelow < maxHeight && spaceAbove > spaceBelow ? 'above' : 'below';
    const available = placement === 'below' ? spaceBelow : spaceAbove;

    setPosition({
      left,
      width: menuWidth,
      maxHeight: Math.max(96, Math.min(maxHeight, available)),
      placement,
      ...(placement === 'below'
        ? { top: rect.bottom + gap }
        : { bottom: viewportHeight - rect.top + gap }),
    });
  }, [align, anchorRef, gap, maxHeight, minWidth, preferSide, width]);

  // Measure before paint when the menu opens, so it never flashes at a
  // stale spot; hide it until the first measurement lands.
  useLayoutEffect(() => {
    if (open) {
      measure();
    }
  }, [open, measure]);

  // Keep the menu glued to its anchor while the page scrolls or the
  // viewport changes. Scrolling inside the menu itself must not move it.
  useEffect(() => {
    if (!open) {
      return undefined;
    }

    function handleScroll(event: Event) {
      if (
        event.target instanceof Node &&
        menuRef.current?.contains(event.target)
      ) {
        return;
      }
      measure();
    }

    window.addEventListener('scroll', handleScroll, {
      capture: true,
      passive: true,
    });
    window.addEventListener('resize', measure);

    return () => {
      window.removeEventListener('scroll', handleScroll, { capture: true });
      window.removeEventListener('resize', measure);
    };
  }, [open, measure]);

  const style: CSSProperties = position
    ? {
        position: 'fixed',
        left: position.left,
        width: position.width,
        maxHeight: position.maxHeight,
        zIndex: MENU_Z_INDEX,
        ...(position.placement === 'above'
          ? { bottom: position.bottom }
          : { top: position.top }),
      }
    : {
        position: 'fixed',
        left: 0,
        top: 0,
        visibility: 'hidden',
        zIndex: MENU_Z_INDEX,
      };

  return { menuRef, style, placement: position?.placement ?? 'below' };
}
