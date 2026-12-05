'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, apiFetch } from '@/lib/api-client';
import { TurnstileWidget } from '@/components/admin/turnstile-widget';
import { Button, Input, Label, MutedText, PageTitle } from '@/components/ui';

interface AdminLoginProps {
  adminPath: string;
}

export function AdminLogin({ adminPath }: AdminLoginProps) {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    apiFetch<unknown>('/admin/comments?limit=1')
      .then(() => {
        if (!cancelled) {
          router.replace(`/${adminPath}/comments`);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setChecking(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [adminPath, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await apiFetch<{ user: unknown }>('/auth/admin-login', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
          rememberMe,
          turnstileToken: turnstileToken ?? undefined,
        }),
      });
      router.replace(`/${adminPath}/comments`);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        setError('Too many attempts. Please wait and try again.');
      } else {
        setError('Invalid email or password.');
      }

      setTurnstileResetKey((current) => current + 1);
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-950 px-6 py-12">
      <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 shadow-xl">
        <PageTitle>Admin login</PageTitle>
        <MutedText className="mt-2">
          Restricted area. Authorised staff only.
        </MutedText>

        {checking ? (
          <MutedText className="mt-6">Checking session…</MutedText>
        ) : (
          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            <div>
              <Label
                htmlFor="email"
              >
                Email
              </Label>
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
              <Label
                htmlFor="password"
              >
                Password
              </Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-zinc-400">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(event) => setRememberMe(event.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
              Remember me for 7 days
            </label>

            <TurnstileWidget
              onToken={setTurnstileToken}
              resetKey={turnstileResetKey}
            />

            {error ? (
              <p
                className="rounded-lg bg-red-950/50 px-3 py-2 text-sm text-red-300"
                role="alert"
              >
                {error}
              </p>
            ) : null}
            <Button variant="primary" size="lg"
              type="submit"
              disabled={loading} className="w-full"
            >
              {loading ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
        )}
      </section>
    </main>
  );
}
