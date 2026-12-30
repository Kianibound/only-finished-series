'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Suspense, useState } from 'react';
import { BackToHome } from '@/components/back-to-home';
import { SiteHeader } from '@/components/site-header';
import { logout } from '@/lib/logout';
import { AdminCommentsTab } from './admin-dashboard';
import { ImportTab } from './import-tab';
import { ReportsTab } from './reports-dashboard';
import { SuggestionsTab } from './suggestions-dashboard';
import { Button, Card } from '@/components/ui';

export type AdminPanelTab = 'comments' | 'suggestions' | 'reports' | 'import';

const TABS: { key: AdminPanelTab; label: string; segment: string }[] = [
  { key: 'comments', label: 'Comments', segment: 'comments' },
  { key: 'suggestions', label: 'Suggested series', segment: 'suggestions' },
  { key: 'reports', label: 'Reports', segment: 'reports' },
  { key: 'import', label: 'Import', segment: 'import' },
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
            <Button
              variant="ghost"
              size="md"
              hoverTone="red"
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
            >
              {loggingOut ? 'Logging out…' : 'Logout'}
            </Button>
          </div>
        </div>
        <Card
          padding="none"
          className="mt-6 flex flex-wrap gap-1.5 p-1.5"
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
        </Card>

        <div className="min-h-[700px]">
          <Suspense
            fallback={<p className="mt-4 text-sm text-zinc-400">Loading…</p>}
          >
            {tab === 'comments' ? (
              <AdminCommentsTab adminPath={adminPath} />
            ) : tab === 'suggestions' ? (
              <SuggestionsTab adminPath={adminPath} />
            ) : tab === 'reports' ? (
              <ReportsTab adminPath={adminPath} />
            ) : (
              <ImportTab />
            )}
          </Suspense>
        </div>
      </main>
    </div>
  );
}
