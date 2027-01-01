import type { Metadata, Viewport } from 'next';
import { PageTransition } from '@/components/page-transition';
import { SiteFooter } from '@/components/site-footer';
import { getSiteUrl } from '@/lib/site-url';
import './globals.css';

const siteUrl = getSiteUrl();
const siteDescription =
  'EndWrap lists only TV series that have actually finished. Browse ended shows, track what you watched, and never wait for a next season again.';

export const viewport: Viewport = {
  themeColor: '#0e1110',
};

export const metadata: Metadata = {
  applicationName: 'EndWrap',
  metadataBase: new URL(siteUrl),
  title: {
    default: 'EndWrap',
    template: '%s | EndWrap',
  },
  description: siteDescription,
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/icons/48', type: 'image/png', sizes: '48x48' },
      { url: '/icons/32', type: 'image/png', sizes: '32x32' },
      { url: '/icons/16', type: 'image/png', sizes: '16x16' },
    ],
    apple: [{ url: '/icons/180', sizes: '180x180' }],
  },
  openGraph: {
    type: 'website',
    siteName: 'EndWrap',
    title: 'EndWrap',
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
    title: 'EndWrap',
    description: siteDescription,
    images: ['/hero.jpg'],
  },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      {/* Exactly one footer per page (site-footer.tsx): fixed and
          compact on infinite-scroll pages, static elsewhere. */}
      <body className="min-h-screen bg-zinc-950 text-zinc-100 antialiased">
        {children}
        <SiteFooter />
        <PageTransition />
      </body>
    </html>
  );
}
