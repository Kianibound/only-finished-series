'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { MouseEvent } from 'react';
import { HOME_LIST_KEY, loadListSnapshot } from '@/lib/list-restore';

interface BackToHomeProps {
  label?: string;
  variant?: 'floating' | 'inline';
}

const ARROW_PATH = 'M19 12H5M12 19l-7-7 7-7';

export function BackToHome({
  label = 'Back',
  variant = 'floating',
}: BackToHomeProps) {
  const router = useRouter();
  const className =
    variant === 'inline'
      ? 'inline-flex h-[38px] items-center gap-2 rounded-full border border-zinc-800 bg-white/[0.04] px-4 text-sm font-semibold text-zinc-100 transition duration-200 ease-out hover:-translate-x-[3px] hover:border-emerald-300'
      : 'fixed left-4 top-4 z-20 inline-flex items-center gap-2 rounded-lg border border-white/20 bg-zinc-950/80 px-3 py-2 text-sm font-medium text-zinc-100 shadow-lg backdrop-blur-sm transition hover:border-emerald-500 hover:text-white';

  // Browser Back restores the home list + scroll position, but a plain
  // Link to "/" does not: a push navigation scrolls to the top by default,
  // which overrides the home page's snapshot restore (ticket 140). When a
  // restorable snapshot for the unfiltered home exists, navigate without
  // the scroll reset and let the home restore put the user back where they
  // were. Otherwise keep the default — a fresh home visit starts at the top.
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    const snapshot = loadListSnapshot(HOME_LIST_KEY);

    if (snapshot !== null && snapshot.filterKey === '') {
      event.preventDefault();
      router.push('/', { scroll: false });
    }
  }

  return (
    <Link href="/" onClick={handleClick} className={className}>
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={ARROW_PATH} />
      </svg>
      {label}
    </Link>
  );
}
