import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from './api-client';
import type { UserProfile } from './api-client';

const FRESH_MS = 10_000;

interface AuthCache {
  user: UserProfile | null;
  loadedAt: number;
}

let cache: AuthCache | null = null;
let inflight: Promise<UserProfile | null> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function loadAuth(force = false): Promise<UserProfile | null> {
  if (!force && cache && Date.now() - cache.loadedAt < FRESH_MS) {
    return Promise.resolve(cache.user);
  }

  if (!inflight) {
    inflight = apiFetch<UserProfile>('/users/me')
      .then((profile) => {
        cache = { user: profile, loadedAt: Date.now() };
        return profile;
      })
      .catch(() => {
        cache = { user: null, loadedAt: Date.now() };
        return null;
      })
      .finally(() => {
        inflight = null;
        emit();
      });
  }

  return inflight;
}

export function invalidateAuthCache(): void {
  cache = null;
}

/**
 * Marks the shared auth state as signed out and notifies every mounted hook
 * so headers and other consumers update immediately after logout.
 */
export function clearCurrentUser(): void {
  cache = { user: null, loadedAt: Date.now() };
  emit();
}

export function refreshCurrentUser(): void {
  cache = null;
  void loadAuth(true);
}

export function useCurrentUser() {
  const [user, setUser] = useState<UserProfile | null>(cache?.user ?? null);
  const [loading, setLoading] = useState(cache === null);

  useEffect(() => {
    let cancelled = false;

    function apply(next: UserProfile | null) {
      if (!cancelled) {
        setUser(next);
        setLoading(false);
      }
    }

    const listener = () => {
      if (cache) {
        apply(cache.user);
      }
    };

    listeners.add(listener);

    void loadAuth().then(apply);

    return () => {
      cancelled = true;
      listeners.delete(listener);
    };
  }, []);

  const refresh = useCallback(() => {
    cache = null;
    setLoading(true);
    void loadAuth(true).then((next) => {
      setUser(next);
      setLoading(false);
    });
  }, []);

  return { user, loading, refresh };
}
