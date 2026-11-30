'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, apiFetch } from '@/lib/api-client';
import type { UserProfile } from '@/lib/api-client';
import { AuthBackground } from '@/components/auth-background';

export default function ProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    apiFetch<UserProfile>('/users/me')
      .then((profile) => {
        if (cancelled) {
          return;
        }

        setUser(profile);
        setName(profile.name ?? '');
      })
      .catch((requestError: unknown) => {
        if (cancelled) {
          return;
        }

        if (requestError instanceof ApiError && requestError.status === 401) {
          router.replace('/auth/login');
          return;
        }

        setError('Could not load your profile. Please try again.');
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [router]);

  async function handleUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setSaving(true);

    try {
      const updated = await apiFetch<UserProfile>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      });
      setUser(updated);
      setName(updated.name ?? '');
      setMessage('Name updated successfully.');
    } catch {
      setError('Could not save your name. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    try {
      await apiFetch<{ success: true }>('/auth/logout', { method: 'POST' });
    } finally {
      router.push('/auth/login');
      router.refresh();
    }
  }

  if (loading) {
    return (
      <main className="relative flex min-h-screen items-center justify-center px-6">
        <AuthBackground />
        <p className="text-zinc-400">Loading…</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="relative flex min-h-screen items-center justify-center px-6">
        <AuthBackground />
        <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 text-center">
          <p className="text-red-300" role="alert">
            {error ?? 'You need to log in to view your profile.'}
          </p>
          <Link
            className="mt-4 inline-block text-emerald-400 hover:text-emerald-300"
            href="/auth/login"
          >
            Go to login
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center px-6 py-12">
      <AuthBackground />
      <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Profile</h1>
            <p className="mt-1 text-sm text-zinc-400">Your account details</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 transition hover:border-red-500 hover:text-red-300"
          >
            Log out
          </button>
        </div>

        <dl className="mt-6 space-y-3 text-sm">
          <div className="flex justify-between gap-4 border-b border-zinc-800 pb-3">
            <dt className="text-zinc-400">ID</dt>
            <dd className="font-mono text-zinc-200">{user.id}</dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-zinc-800 pb-3">
            <dt className="text-zinc-400">Email</dt>
            <dd className="text-zinc-200">{user.email}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-zinc-400">Name</dt>
            <dd className="text-zinc-200">{user.name ?? 'No name'}</dd>
          </div>
        </dl>

        <form className="mt-6 space-y-3" onSubmit={handleUpdate}>
          <label className="block text-sm text-zinc-300" htmlFor="name">
            Change name
          </label>
          <input
            id="name"
            type="text"
            required
            minLength={2}
            maxLength={50}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-3 text-zinc-100 outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-emerald-600 px-4 py-3 font-medium text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save name'}
          </button>
        </form>

        {message ? (
          <p className="mt-4 rounded-lg bg-emerald-950/50 px-3 py-2 text-sm text-emerald-300">
            {message}
          </p>
        ) : null}
        {error ? (
          <p
            className="mt-4 rounded-lg bg-red-950/50 px-3 py-2 text-sm text-red-300"
            role="alert"
          >
            {error}
          </p>
        ) : null}

        <Link
          className="mt-6 block text-center text-sm text-zinc-400 hover:text-zinc-200"
          href="/"
        >
          Back to home
        </Link>
      </section>
    </main>
  );
}
