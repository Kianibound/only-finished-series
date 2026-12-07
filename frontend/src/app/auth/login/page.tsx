'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';
import type { UserProfile } from '@/lib/api-client';
import { authErrorMessage } from '@/lib/errors';
import { invalidateAuthCache } from '@/lib/use-current-user';
import { OAuthButtons } from '@/components/oauth-buttons';
import { AuthBackground } from '@/components/auth-background';
import { BackToHome } from '@/components/back-to-home';
import { Button, Input, Label, MutedText, PageTitle } from '@/components/ui';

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
  const [loading, setLoading] = useState(false);

  const next = searchParams.get('next');
  const safeNext =
    next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  const showWatchlistNotice =
    safeNext === '/watchlist' || searchParams.get('reason') === 'watchlist';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await apiFetch<{ user: UserProfile }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      invalidateAuthCache();
      router.push(safeNext);
      router.refresh();
    } catch (error) {
      setError(authErrorMessage(error, 'login'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center px-6 py-12">
      <AuthBackground />
      <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 shadow-xl">
        <div className="mb-5">
          <BackToHome variant="inline" label="Back to home" />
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
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>

          {error ? (
            <p
              className="rounded-lg bg-red-950/50 px-3 py-2 text-sm text-red-300"
              role="alert"
            >
              {error}
            </p>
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
