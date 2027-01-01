import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'EndWrap',
    short_name: 'EndWrap',
    description:
      'Only finished series — no waiting for a next season. Browse ended shows and track what you watched.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0e1110',
    theme_color: '#0e1110',
    icons: [
      { src: '/icons/192', sizes: '192x192', type: 'image/png' },
      { src: '/icons/512', sizes: '512x512', type: 'image/png' },
      {
        src: '/icons/maskable-512',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
