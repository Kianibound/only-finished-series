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

/**
 * Top 100 is auth-independent, so it renders in every state (guest,
 * user, admin) and its space is reserved in the loading skeleton —
 * the nav never changes width or jumps when auth resolves. On mobile
 * it sits beside the search bar (second row) instead of squeezing the
 * logo + auth buttons row; from sm up it lives in the nav.
 */
function TrophyIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-[15px] w-[15px] shrink-0 text-amber-300 transition-transform duration-200 group-hover:-rotate-6"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  );
}

function Top100NavLink({
  pathname,
  className = '',
}: {
  pathname: string;
  className?: string;
}) {
  const active = pathname === '/top-100';
  return (
    <Link
      href="/top-100"
      data-nav-item
      aria-current={active ? 'page' : undefined}
      className={`${NAV_ITEM} nav-item-primary group gap-1.5 border px-3 transition-[border-color,background-color,color] duration-200 ease-out sm:px-3 ${
        active
          ? 'border-emerald-300/70 bg-emerald-300/[0.16] text-emerald-50'
          : 'border-emerald-300/40 bg-emerald-300/[0.07] text-emerald-100 hover:border-emerald-300/70 hover:bg-emerald-300/[0.13] hover:text-emerald-50'
      } ${className}`}
    >
      <TrophyIcon />
      <span className="nav-lbl">Top 100</span>
    </Link>
  );
}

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
      {/* First pill = boxed Top 100 link (icon + label), same width. */}
      <span className="hidden h-9 w-[6.25rem] rounded-full border border-emerald-300/25 bg-emerald-300/[0.07] motion-safe:animate-pulse sm:block" />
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
      {/* Center column 26rem (was 28rem): with Top 100 in the nav, the
          side columns need the extra room so guest/user navs fit one
          row from lg up instead of wrapping. The boxed Top 100 button
          (icon + border) is wider, so at lg the center narrows to
          23.5rem to compensate; xl restores 26rem. Search stays
          centered in its column at every width. */}
      <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,26rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,23.5rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)_minmax(0,1fr)]">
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

        <div className="col-span-2 row-start-2 flex w-full min-w-0 items-center gap-1 sm:col-span-1 sm:col-start-2 sm:row-start-1">
          <Top100NavLink pathname={pathname} className="shrink-0 sm:hidden" />
          <SearchBox
            key={searchQuery ?? ''}
            initialQuery={searchQuery}
            onSearch={(query) => {
              // Searching from a filtered list keeps those filters:
              // carry the known filter params into the results page
              // (and back home when the search is cleared) instead of
              // silently resetting them.
              const filterKeys = [
                'genre',
                'network',
                'type',
                'year',
                'minRating',
                'sort',
              ];
              const current = new URLSearchParams(window.location.search);
              const carried = new URLSearchParams();

              if (['/', '/browse', '/search'].includes(pathname)) {
                for (const key of filterKeys) {
                  const value = current.get(key);

                  if (value) {
                    carried.set(key, value);
                  }
                }
              }

              if (query) {
                carried.set('q', query);
                router.push(`/search?${carried.toString()}`);
              } else {
                const carriedQuery = carried.toString();
                router.push(carriedQuery ? `/?${carriedQuery}` : '/');
              }
            }}
            className="min-w-0 flex-1"
          />
        </div>

        {loading ? (
          <NavSkeleton />
        ) : user ? (
          <NavWithPill>
            <Top100NavLink pathname={pathname} className="max-sm:hidden" />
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
            <Top100NavLink pathname={pathname} className="max-sm:hidden" />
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
