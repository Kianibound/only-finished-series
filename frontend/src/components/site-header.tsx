'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Sora } from 'next/font/google';
import { useState } from 'react';
import type { ReactNode } from 'react';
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

// Nav items keep the h-11 touch target; C1a underline draws on hover and
// stays for the current page (see .nav-item in globals.css). No glow.
const NAV_ITEM =
  'nav-item relative z-[1] inline-flex h-11 items-center justify-center whitespace-nowrap rounded-full px-2.5 text-sm sm:px-3.5 font-semibold text-zinc-100 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500';

function NavWithPill({ children }: { children: ReactNode }) {
  return (
    <nav className="relative col-start-2 row-start-1 flex flex-wrap items-center justify-end gap-1 justify-self-end sm:col-start-3">
      {children}
    </nav>
  );
}

/**
 * Auth state is unknown on first paint (client fetch). Reserve the nav
 * buttons' space with same-height placeholders so the search bar — in its
 * own fixed center grid column — never moves when the real buttons swap in.
 */
function NavSkeleton() {
  return (
    <nav
      aria-hidden="true"
      className="col-start-2 row-start-1 flex h-11 items-center justify-end gap-1 justify-self-end sm:col-start-3"
    >
      <span className="h-9 w-[4.75rem] rounded-full bg-white/[0.06] motion-safe:animate-pulse" />
      <span className="h-9 w-[5.5rem] rounded-full border border-emerald-300/25 bg-emerald-300/[0.05] motion-safe:animate-pulse" />
    </nav>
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
    <header className="sticky top-0 z-[60] border-b border-white/10 bg-[rgba(14,17,16,0.94)]">
      <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,28rem)_minmax(0,1fr)]">
        <Link
          href="/"
          className="group col-start-1 row-start-1 flex min-w-0 items-center gap-2.5 justify-self-start"
        >
          <Image
            decoding="async"
            src="/logo.svg"
            alt=""
            width={34}
            height={34}
            unoptimized
            priority
            className="h-[34px] w-[34px] transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105"
          />
          <span
            className={`${sora.className} truncate text-lg font-extrabold tracking-tight sm:text-2xl`}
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
          className="col-span-2 row-start-2 w-full sm:col-span-1 sm:col-start-2 sm:row-start-1"
        />

        {loading ? (
          <NavSkeleton />
        ) : user ? (
          <NavWithPill>
            {user.role === 'ADMIN' && user.adminPanelPath ? (
              <Link
                href={user.adminPanelPath}
                data-nav-item
                className={`${NAV_ITEM} border border-emerald-300/35 text-emerald-300`}
              >
                <span className="nav-lbl">Admin Panel</span>
              </Link>
            ) : null}
            <Link
              href="/profile"
              aria-label="Your profile"
              className="relative z-[1] shrink-0 rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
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
              data-nav-item
              aria-current={pathname === '/profile' ? 'page' : undefined}
              className={NAV_ITEM}
            >
              <span className="nav-lbl">Profile</span>
            </Link>
            <button
              type="button"
              data-nav-item
              onClick={handleLogout}
              disabled={loggingOut}
              className={`${NAV_ITEM} cursor-pointer disabled:cursor-not-allowed disabled:opacity-60`}
            >
              <span className="nav-lbl">
                {loggingOut ? 'Logging out…' : 'Logout'}
              </span>
            </button>
          </NavWithPill>
        ) : (
          <NavWithPill>
            <Link href="/auth/register" data-nav-item className={NAV_ITEM}>
              <span className="nav-lbl">Register</span>
            </Link>
            <Link
              href="/auth/login"
              data-nav-item
              className={`${NAV_ITEM} nav-item-primary border border-emerald-300 px-5 font-bold text-emerald-300 transition-[border-color,color,background-color] duration-200 ease-out hover:border-[#eafff2] hover:bg-emerald-300/[0.07] hover:text-[#eafff2]`}
            >
              <span className="nav-lbl">Log in</span>
            </Link>
          </NavWithPill>
        )}
      </div>
    </header>
  );
}
