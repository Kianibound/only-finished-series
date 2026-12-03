const GUEST_TOKEN_KEY = 'puzzle_guest_token';

export function getGuestToken(): string {
  try {
    const existing = window.localStorage.getItem(GUEST_TOKEN_KEY);

    if (existing) {
      return existing;
    }

    const token =
      typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(GUEST_TOKEN_KEY, token);

    return token;
  } catch {
    return 'guest-fallback';
  }
}
