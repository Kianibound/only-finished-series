'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Sora } from 'next/font/google';
import { useState } from 'react';
import { SearchBox } from '@/components/search-box';
import { UserAvatar } from '@/components/user-avatar';
import { logout } from '@/lib/logout';
import { useCurrentUser } from '@/lib/use-current-user';

const sora = Sora({
  subsets: ['latin'],
  weight: ['800'],
  display: 'swap',
});

interface SiteHeaderProps {
  searchQuery?: string;
  authRequired?: boolean;
}

const AUTH_REQUIRED_PATHS = ['/profile', '/watchlist'];

function pathRequiresLogin(pathname: string): boolean {
  return AUTH_REQUIRED_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

export function SiteHeader({
  searchQuery,
  authRequired = false,
}: SiteHeaderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading, refresh } = useCurrentUser();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);

    try {
      await logout();

      if (authRequired || pathRequiresLogin(pathname)) {
        router.push('/');
      } else {
        refresh();
        router.refresh();
      }
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <header className="border-b border-zinc-800">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4">
        <Link href="/" className="flex items-center gap-2">
          <Image
            src="/logo.svg"
            alt=""
            width={32}
            height={32}
            unoptimized
            priority
            className="h-8 w-8"
          />
          <span
            className={`${sora.className} text-xl font-extrabold tracking-tight sm:text-2xl`}
          >
            Finished Series
          </span>
        </Link>

        <SearchBox
          key={searchQuery ?? ''}
          initialQuery={searchQuery}
          onSearch={(query) => {
            router.push(query ? `/?q=${encodeURIComponent(query)}` : '/');
          }}
          className="order-3 w-full max-w-md sm:order-2 sm:w-auto sm:flex-1"
        />

        {loading ? (
          <nav aria-hidden="true" className="flex items-center gap-3 text-sm" />
        ) : user ? (
          <nav className="order-2 flex items-center gap-3 text-sm sm:order-3">
            <Link
              href="/suggest"
              className="rounded-lg border border-zinc-700 px-3 py-2 text-zinc-200 transition hover:border-emerald-500"
            >
              Suggest a series
            </Link>
            {user.role === 'ADMIN' && user.adminPanelPath ? (
              <Link
                href={user.adminPanelPath}
                className="rounded-lg border border-emerald-700 bg-emerald-950/40 px-3 py-2 font-medium text-emerald-300 transition hover:border-emerald-500 hover:text-emerald-200"
              >
                Admin Panel
              </Link>
            ) : null}
            <Link
              href="/profile"
              aria-label="Your profile"
              className="rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <UserAvatar
                userId={user.id}
                version={user.avatar?.version}
                size="sm"
                alt="Your avatar"
              />
            </Link>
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
          <nav className="order-2 flex items-center gap-3 text-sm sm:order-3">
            <Link
              href="/suggest"
              className="rounded-lg border border-zinc-700 px-3 py-2 text-zinc-200 transition hover:border-emerald-500"
            >
              Suggest a series
            </Link>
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
