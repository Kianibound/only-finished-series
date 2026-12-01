'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, apiFetch } from '@/lib/api-client';
import { TurnstileWidget } from '@/components/admin/turnstile-widget';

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
        <h1 className="text-2xl font-bold">Admin login</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Restricted area. Authorised staff only.
        </p>

        {checking ? (
          <p className="mt-6 text-sm text-zinc-400">Checking session…</p>
        ) : (
          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label
                className="mb-1 block text-sm text-zinc-300"
                htmlFor="email"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-3 text-zinc-100 outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label
                className="mb-1 block text-sm text-zinc-300"
                htmlFor="password"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-3 text-zinc-100 outline-none focus:border-emerald-500"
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

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-emerald-600 px-4 py-3 font-medium text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
