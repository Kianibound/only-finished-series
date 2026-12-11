import { resolve } from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Client router cache: reuse a visited dynamic page for 30s instead of
    // refetching it (default is 0 = always refetch). Static pages stay 5 min.
    staleTimes: {
      dynamic: 30,
      static: 300,
    },
  },
  images: {
    // Long optimizer cache for the images it still handles.
    minimumCacheTTL: 2592000, // 30 days, in seconds
    // TMDB imagery is served pre-optimized (WebP/AVIF, exact preset
    // sizes) by our backend image proxy, so next/image is used with
    // `unoptimized` for those and the optimizer only handles local
    // assets and YouTube thumbnails. See docs/images.md.
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'i.ytimg.com',
      },
      {
        // Backend image proxy (dev + production API host). Images are
        // requested unoptimized; this pattern only whitelists the host.
        protocol: 'http',
        hostname: 'localhost',
      },
      {
        protocol: 'https',
        hostname: '**',
        pathname: '/images/**',
      },
    ],
  },
  turbopack: {
    root: resolve(__dirname),
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
