'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BLUR_DATA_URL } from '@/lib/images';
import { Skeleton } from '@/components/ui';

interface ImageWithFallbackProps {
  src: string;
  alt: string;
  sizes: string;
  className?: string;
  priority?: boolean;
  fallback: ReactNode;
}

/**
 * Fill-mode next/image with a skeleton while loading and a graceful
 * placeholder when the image fails to load (e.g. a transient upstream fetch
 * error). A first failure retries once after a short delay before giving up;
 * the fallback replaces the broken-image icon; it is a safety net, not a
 * URL-mapping fix. The skeleton fills the same box the image will occupy,
 * so no layout shift happens when the image arrives.
 */
export function ImageWithFallback({
  src,
  alt,
  sizes,
  className,
  priority,
  fallback,
}: ImageWithFallbackProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [retried, setRetried] = useState(false);
  const [prevSrc, setPrevSrc] = useState(src);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A new src is a new image: reset the load state during render (React's
  // documented "adjusting state when a prop changes" pattern) so a stale
  // "loaded" does not hide the skeleton and a spent retry does not carry
  // over. Doing this reset in an effect trips the
  // react-hooks/set-state-in-effect lint rule with a cascading render.
  if (prevSrc !== src) {
    setPrevSrc(src);
    setFailed(false);
    setLoaded(false);
    setRetried(false);
  }

  // Never fire the retry after unmount.
  useEffect(() => {
    return () => {
      if (retryTimerRef.current !== null) {
        clearTimeout(retryTimerRef.current);
      }
    };
  }, []);

  function handleError() {
    if (!retried) {
      setRetried(true);
      retryTimerRef.current = setTimeout(() => {
        setRetryKey((key) => key + 1);
      }, 1500);
      return;
    }
    setFailed(true);
  }

  if (failed) {
    return <>{fallback}</>;
  }

  return (
    <>
      {!loaded && (
        <Skeleton className="absolute inset-0 h-full w-full bg-zinc-900" />
      )}
      <Image
        decoding="async"
        key={retryKey}
        src={src}
        alt={alt}
        width={342}
        height={513}
        sizes={sizes}
        priority={priority}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        placeholder="blur"
        blurDataURL={BLUR_DATA_URL}
        unoptimized
        className={`absolute inset-0 h-full w-full ${className ?? ''}`}
        onLoad={() => setLoaded(true)}
        onError={handleError}
      />
    </>
  );
}
