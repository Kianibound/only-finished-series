import { useCallback, useEffect, useState } from 'react';
import { ApiError } from './api-client';
import { fetchWatched, markWatched, unmarkWatched } from './watched-api';

interface WatchedCache {
  userId: number;
  ids: Set<number>;
  total: number;
}

let cache: WatchedCache | null = null;
let inflight: Promise<WatchedCache> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

async function loadWatched(userId: number): Promise<WatchedCache> {
  if (cache?.userId === userId) {
    return cache;
  }

  if (!inflight) {
    inflight = fetchWatched()
      .then((result) => {
        const next: WatchedCache = {
          userId,
          ids: new Set(result.items),
          total: result.total,
        };
        cache = next;
        return next;
      })
      .catch(() => {
        const next: WatchedCache = {
          userId,
          ids: new Set<number>(),
          total: 0,
        };
        cache = next;
        return next;
      })
      .finally(() => {
        inflight = null;
        emit();
      });
  }

  return inflight;
}

function update(userId: number, tmdbId: number, watched: boolean): void {
  const base =
    cache?.userId === userId ? cache : { ids: new Set<number>(), total: 0 };
  const had = base.ids.has(tmdbId);
  const ids = new Set(base.ids);

  let total = base.total;

  if (watched) {
    ids.add(tmdbId);

    if (!had) {
      total += 1;
    }
  } else {
    ids.delete(tmdbId);

    if (had) {
      total = Math.max(0, total - 1);
    }
  }

  cache = { userId, ids, total };
  emit();
}

export function useWatchedState(userId: number | null) {
  const [ids, setIds] = useState<Set<number>>(() =>
    userId !== null && cache?.userId === userId
      ? new Set(cache.ids)
      : new Set<number>(),
  );
  const [total, setTotal] = useState<number>(() =>
    userId !== null && cache?.userId === userId ? cache.total : 0,
  );

  useEffect(() => {
    if (userId === null) {
      return;
    }

    let cancelled = false;

    const listener = () => {
      if (!cancelled && cache?.userId === userId) {
        setIds(new Set(cache.ids));
        setTotal(cache.total);
      }
    };

    listeners.add(listener);

    void loadWatched(userId).then((next) => {
      if (!cancelled) {
        setIds(new Set(next.ids));
        setTotal(next.total);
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

      const watched =
        cache?.userId === userId ? cache.ids.has(tmdbId) : ids.has(tmdbId);

      try {
        if (watched) {
          await unmarkWatched(tmdbId);
        } else {
          await markWatched(tmdbId);
        }

        update(userId, tmdbId, !watched);
        return !watched;
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          update(userId, tmdbId, true);
          return true;
        }

        if (error instanceof ApiError && error.status === 404 && watched) {
          update(userId, tmdbId, false);
          return false;
        }

        throw error;
      }
    },
    [ids, userId],
  );

  const isWatched = useCallback((tmdbId: number) => ids.has(tmdbId), [ids]);

  return { ids, total, isWatched, toggle };
}
