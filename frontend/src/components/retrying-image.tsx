'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';

const RETRY_DELAYS_MS = [1000, 2000, 4000] as const;

/**
 * Shared retry state for proxied images. The backend answers a
 * retryable 503 while real artwork is still being fetched upstream;
 * retrying with a cache-busting query at 1s/2s/4s lets the real image
 * replace the skeleton instead of a stuck placeholder. State resets
 * during render when src changes (react-hooks/set-state-in-effect),
 * and timers are cleaned up on unmount / src change.
 */
export function useRetryingImageSrc(src: string, onFailed?: () => void) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [prevSrc, setPrevSrc] = useState(src);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (prevSrc !== src) {
    setPrevSrc(src);
    setAttempt(0);
    setLoaded(false);
    setFailed(false);
  }

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, [src]);

  function onLoad() {
    setLoaded(true);
  }

  function onError() {
    if (attempt >= RETRY_DELAYS_MS.length) {
      setFailed(true);
      onFailed?.();
      return;
    }
    const delay = RETRY_DELAYS_MS[attempt];
    timerRef.current = setTimeout(() => {
      setAttempt((current) => current + 1);
    }, delay);
  }

  const retrySrc =
    attempt === 0 ? src : `${src}${src.includes('?') ? '&' : '?'}r=${attempt}`;

  return { retrySrc, loaded, failed, onLoad, onError };
}

interface RetryingImageProps {
  src: string;
  alt: string;
  sizes: string;
  className?: string;
  style?: CSSProperties;
  fill?: boolean;
  width?: number;
  height?: number;
  priority?: boolean;
  eager?: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
  /** Fade in on load; disable where CSS already owns opacity (hero). */
  fadeIn?: boolean;
  fallback?: ReactNode;
  onLoad?: () => void;
  onFailed?: () => void;
}

/** next/image (unoptimized proxy URL) with retry + fade-in. */
export function RetryingImage({
  src,
  alt,
  sizes,
  className,
  style,
  fill,
  width,
  height,
  priority,
  eager,
  fetchPriority,
  fadeIn = true,
  fallback = null,
  onLoad,
  onFailed,
}: RetryingImageProps) {
  const retry = useRetryingImageSrc(src, onFailed);
  if (retry.failed) {
    return <>{fallback}</>;
  }

  const fadeClass = fadeIn
    ? `transition-opacity duration-300 ${retry.loaded ? 'opacity-100' : 'opacity-0'}`
    : '';

  return (
    <Image
      decoding="async"
      src={retry.retrySrc}
      alt={alt}
      fill={fill}
      width={fill ? undefined : width}
      height={fill ? undefined : height}
      sizes={sizes}
      priority={priority}
      loading={priority || eager ? 'eager' : 'lazy'}
      fetchPriority={fetchPriority}
      unoptimized
      style={style}
      className={`${className ?? ''} ${fadeClass}`}
      onLoad={() => {
        retry.onLoad();
        onLoad?.();
      }}
      onError={retry.onError}
    />
  );
}
