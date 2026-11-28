import { ApiError } from './api-client';

export function authErrorMessage(
  error: unknown,
  mode: 'login' | 'register',
): string {
  if (error instanceof ApiError) {
    if (error.status === 409) {
      return 'This email is already registered.';
    }

    if (error.status === 401) {
      return mode === 'login'
        ? 'Incorrect email or password.'
        : 'The details you entered are invalid.';
    }

    if (error.status === 429) {
      return 'Too many attempts. Please try again shortly.';
    }

    if (error.status === 400) {
      return 'The details you entered are invalid.';
    }
  }

  return 'Could not reach the server. Please try again.';
}
