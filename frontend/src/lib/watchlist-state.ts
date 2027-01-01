import { useCallback, useEffect, useState } from 'react';
import { ApiError } from './api-client';
import {
  addToWatchlist,
  fetchWatchlist,
  removeFromWatchlist,
} from './watchlist-api';

const PAGE_SIZE = 50;
const MAX_PAGES = 10;

interface WatchlistCache {
  userId: number;
  ids: Set<number>;
}

let cache: WatchlistCache | null = null;
let inflight: Promise<Set<number>> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

async function fetchAllIds(): Promise<Set<number>> {
  const ids = new Set<number>();
  const first = await fetchWatchlist({ page: 1, limit: PAGE_SIZE });

  for (const item of first.items) {
    ids.add(item.tmdbId);
  }

  const lastPage = Math.min(first.totalPages, MAX_PAGES);

  for (let page = 2; page <= lastPage; page += 1) {
    const result = await fetchWatchlist({ page, limit: PAGE_SIZE });

    for (const item of result.items) {
      ids.add(item.tmdbId);
    }
  }

  return ids;
}

async function loadWatchlist(userId: number): Promise<Set<number>> {
  if (cache?.userId === userId) {
    return cache.ids;
  }

  if (!inflight) {
    inflight = fetchAllIds()
      .then((ids) => {
        cache = { userId, ids };
        return ids;
      })
      .catch(() => new Set<number>())
      .finally(() => {
        inflight = null;
        emit();
      });
  }

  return inflight;
}

function update(userId: number, tmdbId: number, saved: boolean): void {
  const base = cache?.userId === userId ? cache.ids : new Set<number>();
  const ids = new Set(base);

  if (saved) {
    ids.add(tmdbId);
  } else {
    ids.delete(tmdbId);
  }

  cache = { userId, ids };
  emit();
}

/**
 * Publish a watchlist change made outside this store (the profile
 * panel removes via the API directly) so bookmark buttons
 * everywhere agree. No-op when the store has not loaded for this
 * viewer yet — inventing a cache here would claim "nothing saved".
 */
export function publishWatchlistChange(
  userId: number,
  tmdbId: number,
  saved: boolean,
): void {
  if (cache?.userId === userId) {
    update(userId, tmdbId, saved);
  }
}

export function useWatchlistState(userId: number | null) {
  const [ids, setIds] = useState<Set<number>>(() =>
    userId !== null && cache?.userId === userId
      ? new Set(cache.ids)
      : new Set<number>(),
  );

  useEffect(() => {
    if (userId === null) {
      return;
    }

    let cancelled = false;

    const listener = () => {
      if (!cancelled && cache?.userId === userId) {
        setIds(new Set(cache.ids));
      }
    };

    listeners.add(listener);

    void loadWatchlist(userId).then((next) => {
      if (!cancelled) {
        setIds(new Set(next));
      }
    });

    return () => {
      cancelled = true;
      listeners.delete(listener);
    };
  }, [userId]);

  const toggle = useCallback(
    async (tmdbId: number): Promise<boolean> => {
      if (userId === null) {
        return false;
      }

      const saved =
        cache?.userId === userId ? cache.ids.has(tmdbId) : ids.has(tmdbId);

      try {
        if (saved) {
          await removeFromWatchlist(tmdbId);
        } else {
          await addToWatchlist(tmdbId);
        }

        update(userId, tmdbId, !saved);
        return !saved;
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          update(userId, tmdbId, true);
          return true;
        }

        if (error instanceof ApiError && error.status === 404 && saved) {
          update(userId, tmdbId, false);
          return false;
        }

        throw error;
      }
    },
    [ids, userId],
  );

  const isSaved = useCallback((tmdbId: number) => ids.has(tmdbId), [ids]);

  return { ids, isSaved, toggle };
}
