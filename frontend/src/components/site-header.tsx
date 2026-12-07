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
import { Button, buttonClasses } from '@/components/ui';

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

// One sizing recipe for every navbar button: fixed height h-10, no wrapping.
// Suggest / Register / Log in use the shared buttonClasses; Admin Panel and
// Profile keep their own colors (emerald pill, white pill) — only the sizing
// is shared, so their look does not change.
const NAV_BUTTON =
  'inline-flex h-10 items-center justify-center whitespace-nowrap';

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
            router.push(query ? `/search?q=${encodeURIComponent(query)}` : '/');
          }}
          className="order-3 w-full max-w-md sm:order-2 sm:w-auto sm:flex-1"
        />

        {loading ? (
          <nav aria-hidden="true" className="flex items-center gap-3 text-sm" />
        ) : user ? (
          <nav className="order-2 flex flex-wrap items-center gap-3 text-sm sm:order-3">
            <Link
              href="/suggest"
              className={`${buttonClasses('ghost', 'md', 'emerald')} ${NAV_BUTTON}`}
            >
              Suggest a series
            </Link>
            {user.role === 'ADMIN' && user.adminPanelPath ? (
              <Link
                href={user.adminPanelPath}
                className={`${NAV_BUTTON} rounded-lg border border-emerald-700 bg-emerald-950/40 px-4 font-medium text-emerald-300 transition hover:border-emerald-500 hover:text-emerald-200`}
              >
                Admin Panel
              </Link>
            ) : null}
            <Link
              href="/profile"
              aria-label="Your profile"
              className="shrink-0 rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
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
              className={`${NAV_BUTTON} rounded-lg bg-zinc-100 px-4 font-medium text-zinc-900 transition hover:bg-white`}
            >
              Profile
            </Link>
            <Button
              variant="ghost"
              size="md"
              hoverTone="red"
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="h-10 whitespace-nowrap"
            >
              {loggingOut ? 'Logging out…' : 'Logout'}
            </Button>
          </nav>
        ) : (
          <nav className="order-2 flex flex-wrap items-center gap-3 text-sm sm:order-3">
            <Link
              href="/suggest"
              className={`${buttonClasses('ghost', 'md', 'emerald')} ${NAV_BUTTON}`}
            >
              Suggest a series
            </Link>
            <Link
              href="/auth/register"
              className={`${buttonClasses('ghost', 'md', 'emerald')} ${NAV_BUTTON}`}
            >
              Register
            </Link>
            <Link
              href="/auth/login"
              className={`${buttonClasses('primary', 'md')} ${NAV_BUTTON}`}
            >
              Log in
            </Link>
          </nav>
        )}
      </div>
    </header>
  );
}
