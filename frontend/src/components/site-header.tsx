'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { useCurrentUser } from '@/lib/use-current-user';

export function SiteHeader() {
  const router = useRouter();
  const { user, loading } = useCurrentUser();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);

    try {
      await apiFetch<{ success: true }>('/auth/logout', { method: 'POST' });
    } finally {
      router.push('/auth/login');
      router.refresh();
    }
  }

  return (
    <header className="border-b border-zinc-800">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4">
        <Link href="/" className="text-lg font-bold tracking-tight">
          Finished Series
        </Link>

        {loading ? (
          <nav aria-hidden="true" className="flex items-center gap-3 text-sm" />
        ) : user ? (
          <nav className="flex items-center gap-3 text-sm">
            <Link
              href="/profile"
              className="rounded-lg bg-zinc-100 px-3 py-2 font-medium text-zinc-900 transition hover:bg-white"
            >
              Profile
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="rounded-lg border border-zinc-700 px-3 py-2 text-zinc-200 transition hover:border-red-500 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loggingOut ? 'Logging out…' : 'Logout'}
            </button>
          </nav>
        ) : (
          <nav className="flex items-center gap-3 text-sm">
            <Link
              href="/auth/register"
              className="rounded-lg border border-zinc-700 px-3 py-2 text-zinc-200 transition hover:border-emerald-500"
            >
              Register
            </Link>
            <Link
              href="/auth/login"
              className="rounded-lg bg-emerald-600 px-3 py-2 font-medium text-white transition hover:bg-emerald-500"
            >
              Log in
            </Link>
          </nav>
        )}
      </div>
    </header>
  );
}
