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
      // The backend reports the failing field in the error message
      // (e.g. "email must be a valid email address"), so surface the
      // email-specific message instead of the generic one.
      if (error.message.includes('email must be a valid email address')) {
        return 'Please enter a valid email address.';
      }

      return 'The details you entered are invalid.';
    }
  }

  return 'Could not reach the server. Please try again.';
}
