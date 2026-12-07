import { resolve } from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // Posters are immutable: a new poster means a new TMDB path/URL, so a
    // long cache TTL is safe and avoids re-fetching from the TMDB CDN
    // (slow/flaky from Tehran) on every expiry.
    minimumCacheTTL: 2592000, // 30 days, in seconds
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'image.tmdb.org',
      },
      {
        protocol: 'https',
        hostname: 'i.ytimg.com',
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
