import { apiFetch } from './api-client';

export async function logout(): Promise<void> {
  try {
    await apiFetch<{ success: true }>('/auth/logout', { method: 'POST' });
  } catch {
    // Treat any failure as logged out; expired cookies are cleared server-side.
  }
}
