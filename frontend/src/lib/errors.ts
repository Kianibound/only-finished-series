import { ApiError } from './api-client';

export function authErrorMessage(
  error: unknown,
  mode: 'login' | 'register',
): string {
  if (error instanceof ApiError) {
    if (error.code === 'EMAIL_NOT_VERIFIED') {
      return 'Please verify your email address first. Check your inbox for the verification link.';
    }

    if (error.status === 409) {
      // Generic on purpose: the backend does not confirm whether
      // the email already has an account (enumeration protection).
      return 'Registration could not be completed. If you already have an account, please sign in.';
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

/**
 * Inline message for the verify/reset/change-password forms. The
 * backend sends a safe, user-facing message with each error code, so
 * surface it; fall back to a generic line for network failures.
 */
export function inlineErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) {
      return 'Too many attempts. Please try again shortly.';
    }

    if (error.code) {
      return error.message;
    }

    if (error.status === 400) {
      return 'The details you entered are invalid.';
    }
  }

  return 'Could not reach the server. Please try again.';
}
