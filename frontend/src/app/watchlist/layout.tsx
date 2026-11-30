import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Your watchlist',
  description:
    'The finished series you saved to watch later, all in one place.',
  alternates: {
    canonical: '/watchlist',
  },
};

export default function WatchlistLayout({
  children,
}: LayoutProps<'/watchlist'>) {
  return children;
}
