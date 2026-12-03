import { apiFetch } from './api-client';
import { getGuestToken } from './guest-token';
import type { UserProfile } from './api-client';

export type OAuthProviderName = 'google' | 'github';

const NEXT_KEY = 'oauth_next';

function isSafeNext(value: string | null): value is string {
  return Boolean(value && value.startsWith('/') && !value.startsWith('//'));
}

export function rememberOAuthNext(next: string | null): void {
  if (isSafeNext(next)) {
    sessionStorage.setItem(NEXT_KEY, next);
  }
}

export function takeOAuthNext(): string {
  const next = sessionStorage.getItem(NEXT_KEY);
  sessionStorage.removeItem(NEXT_KEY);

  return isSafeNext(next) ? next : '/';
}

export async function startOAuth(provider: OAuthProviderName): Promise<void> {
  const { url } = await apiFetch<{ url: string }>(`/auth/${provider}`, {
    method: 'POST',
  });

  window.location.assign(url);
}

export async function completeOAuth(
  provider: OAuthProviderName,
  code: string,
  state: string,
): Promise<UserProfile> {
  const { user } = await apiFetch<{ user: UserProfile }>(
    `/auth/${provider}/callback`,
    {
      method: 'POST',
      body: JSON.stringify({ code, state, guestToken: getGuestToken() }),
    },
  );

  return user;
}
