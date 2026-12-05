'use client';

import Image from 'next/image';
import { useState } from 'react';
import type { ReactNode } from 'react';

interface ImageWithFallbackProps {
  src: string;
  alt: string;
  sizes: string;
  className?: string;
  priority?: boolean;
  fallback: ReactNode;
}

/**
 * Fill-mode next/image with a graceful placeholder when the image fails to
 * load (e.g. a transient upstream fetch error). The fallback replaces the
 * broken-image icon; it is a safety net, not a URL-mapping fix.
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

  if (failed) {
    return <>{fallback}</>;
  }

  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      className={className}
      onError={() => setFailed(true)}
    />
  );
}
