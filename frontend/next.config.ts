import { resolve } from 'node:path';
import type { NextConfig } from 'next';

/**
 * Security headers for every page. External origins inventoried from
 * the code: the backend API (NEXT_PUBLIC_API_URL; images, avatars,
 * and API calls), Cloudflare Turnstile (script + iframe + verify
 * calls), and the YouTube nocookie trailer embed. Provider avatar
 * photos arrive via the backend avatar endpoint redirect, hence
 * img-src https:. Fonts are self-hosted by next/font.
 *
 * script-src keeps 'unsafe-inline' because Next.js ships inline
 * bootstrap scripts; a nonce-based policy would need per-request
 * middleware and would disable static rendering. Even with it, CSP
 * still blocks foreign script origins, framing, plugins, and form
 * posts to other sites.
 */
function apiOrigin(): string {
  try {
    return new URL(process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000')
      .origin;
  } catch {
    return 'http://localhost:3000';
  }
}

function contentSecurityPolicy(): string {
  const isDev = process.env.NODE_ENV !== 'production';
  const api = apiOrigin();

  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${
      isDev ? " 'unsafe-eval'" : ''
    }`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https: ${api}`,
    "font-src 'self' data:",
    `connect-src 'self' ${api} https://challenges.cloudflare.com${
      isDev ? ' ws: wss:' : ''
    }`,
    'frame-src https://www.youtube-nocookie.com https://challenges.cloudflare.com',
    "media-src 'self' https:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

function securityHeaders(): { key: string; value: string }[] {
  const headers = [
    { key: 'Content-Security-Policy', value: contentSecurityPolicy() },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), payment=()',
    },
    {
      key: 'Cross-Origin-Opener-Policy',
      value: 'same-origin-allow-popups',
    },
  ];

  // HSTS only once the site really serves HTTPS (deploy time sets
  // NEXT_PUBLIC_SITE_URL to the https origin); sending it from a
  // local http build would pin localhost to https in the browser.
  if (process.env.NEXT_PUBLIC_SITE_URL?.startsWith('https://')) {
    headers.push({
      key: 'Strict-Transport-Security',
      value: 'max-age=31536000; includeSubDomains',
    });
  }

  return headers;
}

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
    // TMDB imagery and YouTube thumbnails are served pre-optimized
    // (WebP, exact preset sizes) by our backend image proxy, so
    // next/image is used with `unoptimized` for those and the optimizer
    // only handles local assets. See docs/images.md.
    formats: ['image/avif', 'image/webp'],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders(),
      },
    ];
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
