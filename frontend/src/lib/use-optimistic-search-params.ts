'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';

interface PendingQuery {
  /** Latest intended query string. */
  value: string;
  /** URL query when the latest update was issued. */
  base: string;
  /** Every query issued since the URL last caught up. */
  issued: string[];
}

/**
 * URL search params as the source of truth for filter state, without
 * the stale-closure race that reset filters on navigation.
 *
 * router.replace() is asynchronous: after picking "Miniseries" the
 * URL (and useSearchParams) still show the old value until the
 * navigation commits. A quick "Find series" click — or a second
 * filter change — in that window read the OLD params, so the results
 * page opened unfiltered and the picked filter looked reset. The
 * trigger label also flipped back to the old value until commit.
 *
 * This hook keeps the latest intended query as optimistic state:
 * displayed controls and data fetching read it immediately, every
 * update merges into it (never into a stale snapshot), and
 * latestParams() always returns it for follow-up navigation. Once
 * the URL catches up — or moves elsewhere via Back/forward — the
 * optimistic copy is dropped and the URL is truth again, so
 * back/forward and refresh preserve state exactly.
 *
 * Update semantics: a string value sets the param ('' sets an
 * explicitly empty param, which browse uses for "cleared, override
 * the category default"); undefined deletes it.
 */
export function useOptimisticSearchParams() {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const searchParams = useSearchParams();
  const urlQuery = searchParams.toString();
  const [pending, setPending] = useState<PendingQuery | null>(null);

  // The URL moved since the optimistic update was issued. Adjusting
  // state during render is React's documented pattern for this.
  if (pending !== null && urlQuery !== pending.base) {
    if (urlQuery === pending.value) {
      // Our replace committed: the URL is truth again.
      setPending(null);
    } else if (pending.issued.includes(urlQuery)) {
      // An earlier replace committed while a newer one is still in
      // flight: keep the newer optimistic value, rebase onto this URL.
      setPending({ ...pending, base: urlQuery });
    } else {
      // External navigation (Back/forward): the URL wins.
      setPending(null);
    }
  }

  const effectiveQuery = pending?.value ?? urlQuery;
  const params = useMemo(
    () => new URLSearchParams(effectiveQuery),
    [effectiveQuery],
  );

  function navigate(query: string, push: boolean) {
    const href = query ? `${pathname}?${query}` : pathname;

    if (push) {
      router.push(href, { scroll: false });
    } else {
      router.replace(href, { scroll: false });
    }
  }

  function issue(query: string, push: boolean) {
    setPending((current) => ({
      value: query,
      base: current?.base ?? urlQuery,
      issued: [...(current?.issued ?? []), query],
    }));
    navigate(query, push);
  }

  function updateParams(
    updates: Record<string, string | undefined>,
    options: { push?: boolean } = {},
  ) {
    const next = new URLSearchParams(effectiveQuery);

    for (const [key, value] of Object.entries(updates)) {
      if (value === undefined) {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    }

    issue(next.toString(), options.push ?? false);
  }

  /** Replace the whole query (e.g. Reset filters), optimistically. */
  function replaceParams(query: string, options: { push?: boolean } = {}) {
    issue(query, options.push ?? false);
  }

  /**
   * The latest intended params, even if the URL has not caught up —
   * for building a follow-up navigation (home "Find series").
   */
  function latestParams() {
    return new URLSearchParams(effectiveQuery);
  }

  return { params, updateParams, replaceParams, latestParams };
}
