'use client';

import { useRetryingImageSrc } from '@/components/retrying-image';

/**
 * Detail-page wash banner: same retry/fade behavior as every other
 * proxied surface, at the banner's resting 46% opacity. On final
 * failure it renders nothing, leaving the gradient behind it.
 */
export function DetailBannerImage({ src }: { src: string }) {
  const retry = useRetryingImageSrc(src);
  if (retry.failed) {
    return null;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={retry.retrySrc}
      alt=""
      fetchPriority="high"
      decoding="async"
      onLoad={retry.onLoad}
      onError={retry.onError}
      className={`h-full w-full object-cover object-[center_16%] transition-opacity duration-300 ${
        retry.loaded ? 'opacity-[0.46]' : 'opacity-0'
      }`}
    />
  );
}
