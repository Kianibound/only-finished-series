'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ApiError, apiFetch } from '@/lib/api-client';
import type { UserProfile } from '@/lib/api-client';
import { authErrorMessage, inlineErrorMessage } from '@/lib/errors';
import { getGuestToken } from '@/lib/guest-token';
import { invalidateAuthCache } from '@/lib/use-current-user';
import { OAuthButtons } from '@/components/oauth-buttons';
import { AuthBackground } from '@/components/auth-background';
import { BackToHome } from '@/components/back-to-home';
import { Logo } from '@/components/logo';
import { InlineStatus } from '@/components/inline-status';
import {
  Button,
  Input,
  Label,
  MutedText,
  PageTitle,
  PasswordInput,
} from '@/components/ui';

function LoginFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 text-center text-sm text-zinc-400 shadow-xl">
        Loading…
      </section>
    </main>
  );
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resendStatus, setResendStatus] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [resending, setResending] = useState(false);
  const [loading, setLoading] = useState(false);

  const next = searchParams.get('next');
  const safeNext =
    next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  const showWatchlistNotice =
    safeNext === '/watchlist' || searchParams.get('reason') === 'watchlist';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNeedsVerification(false);
    setResendStatus(null);
    setLoading(true);

    try {
      await apiFetch<{ user: UserProfile }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, guestToken: getGuestToken() }),
      });
      invalidateAuthCache();
      router.push(safeNext);
      router.refresh();
    } catch (error) {
      setError(authErrorMessage(error, 'login'));
      setNeedsVerification(
        error instanceof ApiError && error.code === 'EMAIL_NOT_VERIFIED',
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setResendStatus(null);
    setResending(true);

    try {
      await apiFetch<{ success: true }>('/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setResendStatus({
        kind: 'success',
        message:
          'If this account still needs verification, a new link is on its way. Please check your inbox.',
      });
    } catch (error) {
      setResendStatus({ kind: 'error', message: inlineErrorMessage(error) });
    } finally {
      setResending(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center px-6 py-12">
      <AuthBackground />
      <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 shadow-xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <BackToHome variant="inline" label="Back to home" />
          <Logo
            className="text-zinc-100"
            markClassName="h-8 w-8"
            wordmarkClassName="h-[24px]"
          />
        </div>
        <PageTitle>Log in</PageTitle>
        <MutedText className="mt-2">
          Log in to comment and build your watchlist.
        </MutedText>

        {showWatchlistNotice ? (
          <p className="mt-4 rounded-lg border border-emerald-900/60 bg-emerald-950/40 px-3 py-2 text-sm text-emerald-300">
            Log in to see your watchlist.
          </p>
        ) : null}

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <div>
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="password">Password</Label>
            <PasswordInput
              id="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>

          {error ? <InlineStatus kind="error">{error}</InlineStatus> : null}
          {needsVerification ? (
            <Button
              variant="ghost"
              size="md"
              type="button"
              disabled={resending}
              onClick={() => void handleResend()}
              className="w-full"
            >
              {resending ? 'Sending…' : 'Resend verification email'}
            </Button>
          ) : null}
          {resendStatus ? (
            <InlineStatus kind={resendStatus.kind}>
              {resendStatus.message}
            </InlineStatus>
          ) : null}
          <Button
            variant="primary"
            size="lg"
            type="submit"
            disabled={loading}
            className="w-full"
          >
            {loading ? 'Logging in…' : 'Log in'}
          </Button>
        </form>

        <MutedText className="mt-4 text-center">
          <Link
            className="text-emerald-400 hover:text-emerald-300"
            href="/forgot-password"
          >
            Forgot your password?
          </Link>
        </MutedText>

        <OAuthButtons next={next} />
        <MutedText className="mt-6 text-center">
          Don&apos;t have an account?{' '}
          <Link
            className="text-emerald-400 hover:text-emerald-300"
            href="/auth/register"
          >
            Register
          </Link>
        </MutedText>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginContent />
    </Suspense>
  );
}
