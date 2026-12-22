'use client';

import Link from 'next/link';
import { Suspense, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';
import { inlineErrorMessage } from '@/lib/errors';
import { AuthPageFallback, AuthPageShell } from '@/components/auth-page-shell';
import { InlineStatus } from '@/components/inline-status';
import { Button, Input, Label, MutedText } from '@/components/ui';

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const tokenRef = useRef<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [status, setStatus] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    tokenRef.current = searchParams.get('token');
    // Keep the single-use token out of browser history and referrers.
    window.history.replaceState(null, '', '/reset-password');
  }, [searchParams]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);

    if (!tokenRef.current) {
      setStatus({
        kind: 'error',
        message:
          'This reset link is missing its token. Please request a new one.',
      });
      return;
    }

    if (password !== confirmPassword) {
      setStatus({ kind: 'error', message: 'Passwords do not match.' });
      return;
    }

    setLoading(true);

    try {
      await apiFetch<{ success: true }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          token: tokenRef.current,
          newPassword: password,
        }),
      });
      setDone(true);
      setStatus({
        kind: 'success',
        message:
          'Your password has been reset and other sessions were signed out. You can log in with the new password.',
      });
    } catch (error) {
      setStatus({ kind: 'error', message: inlineErrorMessage(error) });
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthPageShell
      title="Reset your password"
      subtitle="Choose a new password for your account."
    >
      <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
        <div>
          <Label htmlFor="password">New password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <MutedText size="xs" className="mt-1">
            At least 8 characters.
          </MutedText>
        </div>

        <div>
          <Label htmlFor="confirm-password">Confirm new password</Label>
          <Input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
        </div>

        {status ? (
          <InlineStatus kind={status.kind}>{status.message}</InlineStatus>
        ) : null}

        {done ? null : (
          <Button
            variant="primary"
            size="lg"
            type="submit"
            disabled={loading}
            className="w-full"
          >
            {loading ? 'Resetting…' : 'Reset password'}
          </Button>
        )}
      </form>

      <MutedText className="mt-6 text-center">
        {done ? (
          <Link
            className="text-emerald-400 hover:text-emerald-300"
            href="/auth/login"
          >
            Go to log in
          </Link>
        ) : (
          <>
            Link expired?{' '}
            <Link
              className="text-emerald-400 hover:text-emerald-300"
              href="/forgot-password"
            >
              Request a new one
            </Link>
          </>
        )}
      </MutedText>
    </AuthPageShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<AuthPageFallback />}>
      <ResetPasswordContent />
    </Suspense>
  );
}
