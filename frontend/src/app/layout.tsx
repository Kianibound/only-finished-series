import type { Metadata } from 'next';
import { PageTransition } from '@/components/page-transition';
import { SiteFooter } from '@/components/site-footer';
import { getSiteUrl } from '@/lib/site-url';
import './globals.css';

const siteUrl = getSiteUrl();
const siteDescription =
  'Only TV series that have actually finished. Browse ended shows, track what you watched, and never wait for a next season again.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'Finished Series',
    template: '%s | Finished Series',
  },
  description: siteDescription,
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon-48.png', type: 'image/png', sizes: '48x48' },
      { url: '/favicon-32.png', type: 'image/png', sizes: '32x32' },
      { url: '/favicon-16.png', type: 'image/png', sizes: '16x16' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
  },
  openGraph: {
    type: 'website',
    siteName: 'Finished Series',
    title: 'Finished Series',
    description: siteDescription,
    url: '/',
    images: [
      {
        url: '/hero.jpg',
        width: 2400,
        height: 800,
        alt: 'Backdrops from finished series',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Finished Series',
    description: siteDescription,
    images: ['/hero.jpg'],
  },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      {/* Bottom padding = sticky footer bar height + safe area, so
          the fixed bar never covers page content (site-footer.tsx). */}
      <body className="min-h-screen bg-zinc-950 pb-[calc(var(--sticky-footer-h)+env(safe-area-inset-bottom))] text-zinc-100 antialiased">
        {children}
        <SiteFooter />
        <PageTransition />
      </body>
    </html>
  );
}
