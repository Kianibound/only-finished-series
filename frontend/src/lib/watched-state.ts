import { useCallback, useEffect, useState } from 'react';
import { ApiError } from './api-client';
import {
  fetchWatched,
  markWatched,
  setWatchedFresh,
  unmarkWatched,
} from './watched-api';
import { clearEndingVote } from './ending-vote-state';

interface WatchedCache {
  userId: number;
  ids: Set<number>;
  fresh: Map<number, boolean | null>;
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
        const ids = new Set<number>();
        const fresh = new Map<number, boolean | null>();

        for (const item of result.items) {
          ids.add(item.tmdbId);
          fresh.set(item.tmdbId, item.fresh);
        }

        const next: WatchedCache = {
          userId,
          ids,
          fresh,
          total: result.total,
        };
        cache = next;
        return next;
      })
      .catch(() => {
        const next: WatchedCache = {
          userId,
          ids: new Set<number>(),
          fresh: new Map<number, boolean | null>(),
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

function update(
  userId: number,
  tmdbId: number,
  watched: boolean,
  fresh: boolean = true,
): void {
  const base =
    cache?.userId === userId
      ? cache
      : {
          ids: new Set<number>(),
          fresh: new Map<number, boolean | null>(),
          total: 0,
        };
  const had = base.ids.has(tmdbId);
  const ids = new Set(base.ids);
  const freshMap = new Map(base.fresh);

  let total = base.total;

  if (watched) {
    ids.add(tmdbId);
    freshMap.set(tmdbId, fresh);

    if (!had) {
      total += 1;
    }
  } else {
    ids.delete(tmdbId);
    freshMap.delete(tmdbId);

    if (had) {
      total = Math.max(0, total - 1);
    }
  }

  cache = { userId, ids, fresh: freshMap, total };
  emit();
}

function updateFresh(userId: number, tmdbId: number, fresh: boolean): void {
  if (cache?.userId !== userId || !cache.ids.has(tmdbId)) {
    return;
  }

  const freshMap = new Map(cache.fresh);
  freshMap.set(tmdbId, fresh);
  cache = { ...cache, fresh: freshMap };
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
  const [fresh, setFresh] = useState<Map<number, boolean | null>>(() =>
    userId !== null && cache?.userId === userId
      ? new Map(cache.fresh)
      : new Map<number, boolean | null>(),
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
        setFresh(new Map(cache.fresh));
      }
    };

    listeners.add(listener);

    void loadWatched(userId).then((next) => {
      if (!cancelled) {
        setIds(new Set(next.ids));
        setTotal(next.total);
        setFresh(new Map(next.fresh));
      }
    });

    return () => {
      cancelled = true;
      listeners.delete(listener);
    };
  }, [userId]);

  const toggle = useCallback(
    async (
      tmdbId: number,
      markFresh: boolean = true,
      watchedAt?: string | null,
    ): Promise<boolean> => {
      if (userId === null) {
        return false;
      }

      const watched =
        cache?.userId === userId ? cache.ids.has(tmdbId) : ids.has(tmdbId);

      try {
        if (watched) {
          await unmarkWatched(tmdbId);
        } else {
          await markWatched(tmdbId, markFresh, watchedAt);
        }

        update(userId, tmdbId, !watched, markFresh);
        if (watched) {
          // Unwatching deletes the ending vote on the backend;
          // drop it from shared UI state immediately too.
          clearEndingVote(tmdbId, userId);
        }
        return !watched;
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          update(userId, tmdbId, true, markFresh);
          return true;
        }

        if (error instanceof ApiError && error.status === 404 && watched) {
          update(userId, tmdbId, false);
          clearEndingVote(tmdbId, userId);
          return false;
        }

        throw error;
      }
    },
    [ids, userId],
  );

  const setFreshFlag = useCallback(
    async (tmdbId: number, value: boolean): Promise<boolean> => {
      if (userId === null) {
        return false;
      }

      try {
        await setWatchedFresh(tmdbId, value);
        updateFresh(userId, tmdbId, value);
        return true;
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          // The watched mark is gone server-side, vote included.
          update(userId, tmdbId, false);
          clearEndingVote(tmdbId, userId);
          return false;
        }

        throw error;
      }
    },
    [userId],
  );

  const isWatched = useCallback((tmdbId: number) => ids.has(tmdbId), [ids]);
  const isFresh = useCallback(
    (tmdbId: number): boolean | null => fresh.get(tmdbId) ?? null,
    [fresh],
  );

  return {
    ids,
    total,
    isWatched,
    isFresh,
    toggle,
    setFresh: setFreshFlag,
  };
}
