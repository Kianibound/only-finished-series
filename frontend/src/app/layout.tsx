import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Finished Series',
  description: 'Only TV series that have actually finished.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-zinc-950 text-zinc-100 antialiased">
        {children}
      </body>
    </html>
  );
}
