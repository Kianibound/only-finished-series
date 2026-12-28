import { normalizeSeriesSummary, type SeriesSummary } from './series-api';

/**
 * Infinite-list restore (ticket 140): when the user leaves a list for a
 * series detail page and comes back, the list remounts fresh — the initial
 * load fetches only page 1, so the browser's own scroll restoration has
 * nothing to restore to. This helper keeps a small snapshot of the list in
 * sessionStorage (it dies with the tab) so the list can come back with its
 * loaded items and its scroll position. One key per list, two snapshots
 * total; each snapshot stores its own filter key, and a restore only happens
 * when the stored filter key matches the current filters.
 */

export const HOME_LIST_KEY = 'series-list:home';
export const BROWSE_LIST_KEY = 'series-list:browse';

export interface ListSnapshot {
  items: SeriesSummary[];
  page: number;
  total: number;
  totalPages: number;
  scrollY: number;
  savedAt: number;
  filterKey: string;
}

/** Stable filter key from the active filter params (sorted, empties dropped). */
export function buildListFilterKey(
  params: Record<string, string | number | undefined>,
): string {
  return Object.entries(params)
    .filter(
      (entry): entry is [string, string | number] =>
        entry[1] !== undefined && entry[1] !== '',
    )
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`,
    )
    .join('&');
}

export function saveListSnapshot(key: string, snapshot: ListSnapshot): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(snapshot));
  } catch {
    // Storage full or unavailable (private mode) — restore is best-effort.
  }
}

function isValidSnapshot(value: unknown): value is ListSnapshot {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const snapshot = value as Record<string, unknown>;

  return (
    Array.isArray(snapshot.items) &&
    snapshot.items.length > 0 &&
    snapshot.items.every(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as Record<string, unknown>).tmdbId === 'number',
    ) &&
    Number.isFinite(snapshot.page) &&
    Number.isFinite(snapshot.total) &&
    Number.isFinite(snapshot.totalPages) &&
    Number.isFinite(snapshot.scrollY) &&
    (snapshot.scrollY as number) >= 0 &&
    typeof snapshot.savedAt === 'number' &&
    typeof snapshot.filterKey === 'string'
  );
}

export function loadListSnapshot(key: string): ListSnapshot | null {
  try {
    const raw = window.sessionStorage.getItem(key);

    if (!raw) {
      return null;
    }

    const parsed: unknown = JSON.parse(raw);

    if (!isValidSnapshot(parsed)) {
      return null;
    }

    // Snapshots saved before a field existed (e.g. worthScore) must
    // not resurrect objects that break current components.
    return { ...parsed, items: parsed.items.map(normalizeSeriesSummary) };
  } catch {
    return null;
  }
}

export function clearListSnapshot(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Best-effort.
  }
}

/** Jump to the saved row instantly ('auto' fallback for old browsers). */
export function scrollToSavedY(savedY: number): void {
  try {
    window.scrollTo({ top: savedY, behavior: 'instant' as ScrollBehavior });
  } catch {
    window.scrollTo({ top: savedY, behavior: 'auto' });
  }
}
