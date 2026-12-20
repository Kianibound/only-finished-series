'use client';

import Image from 'next/image';
import type { ReactNode } from 'react';
import { BLUR_DATA_URL } from '@/lib/images';
import { useRetryingImageSrc } from '@/components/retrying-image';
import { Skeleton } from '@/components/ui';

interface ImageWithFallbackProps {
  src: string;
  alt: string;
  sizes: string;
  className?: string;
  priority?: boolean;
  /** First-screen cards load eagerly without high fetch priority. */
  eager?: boolean;
  fallback: ReactNode;
}

/**
 * Fill-mode next/image with a skeleton while loading, shared
 * 1s/2s/4s retries while the backend answers 503 (artwork still
 * fetching upstream), fade-in on load, and the caller's fallback
 * after the last failure. The skeleton fills the same box the image
 * will occupy, so no layout shift happens when it arrives.
 */
export function ImageWithFallback({
  src,
  alt,
  sizes,
  className,
  priority,
  eager,
  fallback,
}: ImageWithFallbackProps) {
  const retry = useRetryingImageSrc(src);

  if (retry.failed) {
    return <>{fallback}</>;
  }

  return (
    <>
      {!retry.loaded && (
        <Skeleton className="absolute inset-0 h-full w-full bg-zinc-900" />
      )}
      <Image
        decoding="async"
        src={retry.retrySrc}
        alt={alt}
        width={342}
        height={513}
        sizes={sizes}
        priority={priority}
        loading={priority || eager ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        placeholder="blur"
        blurDataURL={BLUR_DATA_URL}
        unoptimized
        className={`absolute inset-0 h-full w-full transition-opacity duration-300 ${
          retry.loaded ? 'opacity-100' : 'opacity-0'
        } ${className ?? ''}`}
        onLoad={retry.onLoad}
        onError={retry.onError}
      />
    </>
  );
}
