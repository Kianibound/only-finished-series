'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { BackToHome } from '@/components/back-to-home';
import { SiteHeader } from '@/components/site-header';
import { logout } from '@/lib/logout';
import { AdminCommentsTab } from './admin-dashboard';
import { SuggestionsTab } from './suggestions-dashboard';

export type AdminPanelTab = 'comments' | 'suggestions';

const TABS: { key: AdminPanelTab; label: string; segment: string }[] = [
  { key: 'comments', label: 'Comments', segment: 'comments' },
  { key: 'suggestions', label: 'Suggested series', segment: 'suggestions' },
];

interface AdminPanelProps {
  adminPath: string;
  tab: AdminPanelTab;
}

export function AdminPanel({ adminPath, tab }: AdminPanelProps) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);

    try {
      await logout();
      router.push('/');
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-950">
      <SiteHeader authRequired />

      <main className="mx-auto max-w-7xl px-4 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
            Admin panel
          </h1>
          <div className="flex flex-wrap items-center gap-3">
            <BackToHome variant="inline" label="Home" />
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-red-500 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loggingOut ? 'Logging out…' : 'Logout'}
            </button>
          </div>
        </div>

        <nav
          className="mt-6 flex flex-wrap gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/60 p-1.5"
          role="tablist"
          aria-label="Admin sections"
        >
          {TABS.map((item) => (
            <Link
              key={item.key}
              href={`/${adminPath}/${item.segment}`}
              role="tab"
              aria-selected={tab === item.key}
              className={`inline-flex items-center rounded-lg px-4 py-2 text-sm font-medium transition ${
                tab === item.key
                  ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="min-h-[700px]">
          {tab === 'comments' ? (
            <AdminCommentsTab adminPath={adminPath} />
          ) : (
            <SuggestionsTab adminPath={adminPath} />
          )}
        </div>
      </main>
    </div>
  );
}
