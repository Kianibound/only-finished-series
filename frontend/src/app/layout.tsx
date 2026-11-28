import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Finished Series',
  description: 'فقط سریال‌هایی که پایانشان مشخص است.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="fa" dir="rtl">
      <body className="min-h-screen bg-zinc-950 text-zinc-100 antialiased">
        {children}
      </body>
    </html>
  );
}
