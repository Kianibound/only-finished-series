'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Sora } from 'next/font/google';
import { useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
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

// Nav items keep the h-11 touch target; the sliding glow pill (measured in
// JS) travels behind the hovered item while its label lifts and a light
// sweep underline draws itself (see .nav-item in globals.css).
const NAV_ITEM =
  'nav-item relative z-[1] inline-flex h-11 items-center justify-center whitespace-nowrap rounded-full px-3.5 text-sm font-semibold text-zinc-100 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500';

interface PillState {
  left: number;
  top: number;
  width: number;
  visible: boolean;
}

function NavWithPill({ children }: { children: ReactNode }) {
  const navRef = useRef<HTMLElement | null>(null);
  const [pill, setPill] = useState<PillState>({
    left: 0,
    top: 0,
    width: 0,
    visible: false,
  });

  function movePill(event: MouseEvent<HTMLElement>) {
    const item = (event.target as HTMLElement).closest<HTMLElement>(
      '[data-nav-item]',
    );
    const nav = navRef.current;

    if (!item || !nav) {
      return;
    }

    setPill({
      left: item.offsetLeft,
      top: item.offsetTop + (item.offsetHeight - 40) / 2,
      width: item.offsetWidth,
      visible: true,
    });
  }

  return (
    <nav
      ref={navRef}
      onMouseOver={movePill}
      onMouseLeave={() =>
        setPill((current) => ({ ...current, visible: false }))
      }
      className="relative order-2 flex flex-wrap items-center gap-1 sm:order-3"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 h-10 rounded-full bg-[linear-gradient(120deg,rgba(135,169,149,0.28),rgba(184,205,194,0.12))] shadow-[inset_0_0_0_1px_rgba(184,205,194,0.45),0_0_22px_rgba(135,169,149,0.35)] transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
        style={{
          width: pill.width,
          opacity: pill.visible ? 1 : 0,
          transform: `translate(${pill.left}px, ${pill.top}px)`,
        }}
      />
      {children}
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
    <header className="sticky top-0 z-[60] border-b border-white/10 bg-[rgba(14,17,16,0.72)] backdrop-blur-[16px] backdrop-saturate-150">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3">
        <Link href="/" className="group flex items-center gap-2.5">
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
          <NavWithPill>
            <Link
              href="/suggest"
              data-nav-item
              className={`${NAV_ITEM} suggest-cta`}
            >
              <span className="nav-lbl relative z-[1]">Suggest a series</span>
            </Link>
            {user.role === 'ADMIN' && user.adminPanelPath ? (
              <Link
                href={user.adminPanelPath}
                data-nav-item
                className={`${NAV_ITEM} text-emerald-300 shadow-[inset_0_0_0_1px_rgba(184,205,194,0.5)]`}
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
            <Link href="/profile" data-nav-item className={NAV_ITEM}>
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
            <Link
              href="/suggest"
              data-nav-item
              className={`${NAV_ITEM} suggest-cta`}
            >
              <span className="nav-lbl relative z-[1]">Suggest a series</span>
            </Link>
            <Link href="/auth/register" data-nav-item className={NAV_ITEM}>
              <span className="nav-lbl">Register</span>
            </Link>
            <Link
              href="/auth/login"
              data-nav-item
              className={`${NAV_ITEM} nav-item-primary btn-shine bg-emerald-300 font-bold text-emerald-950 shadow-[0_10px_30px_rgba(135,169,149,0.35)] transition hover:-translate-y-0.5 hover:bg-emerald-200`}
            >
              <span className="nav-lbl">Log in</span>
            </Link>
          </NavWithPill>
        )}
      </div>
    </header>
  );
}
