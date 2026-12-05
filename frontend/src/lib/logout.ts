import { apiFetch } from './api-client';
import { clearCurrentUser } from './use-current-user';

export async function logout(): Promise<void> {
  try {
    await apiFetch<{ success: true }>('/auth/logout', { method: 'POST' });
  } catch {
    // Treat any failure as logged out; expired cookies are cleared server-side.
  } finally {
    clearCurrentUser();
  }
}
