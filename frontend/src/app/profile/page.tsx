'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, apiFetch } from '@/lib/api-client';
import type { UserProfile } from '@/lib/api-client';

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

        setError('دریافت پروفایل انجام نشد. دوباره تلاش کنید.');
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
      setMessage('نام با موفقیت به‌روزرسانی شد.');
    } catch {
      setError('ذخیره نام انجام نشد. دوباره تلاش کنید.');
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
      <main className="flex min-h-screen items-center justify-center px-6">
        <p className="text-zinc-400">در حال بارگذاری…</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center px-6">
        <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 text-center">
          <p className="text-red-300" role="alert">
            {error ?? 'برای دیدن پروفایل باید وارد شوید.'}
          </p>
          <Link
            className="mt-4 inline-block text-emerald-400 hover:text-emerald-300"
            href="/auth/login"
          >
            رفتن به صفحه ورود
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">پروفایل</h1>
            <p className="mt-1 text-sm text-zinc-400">اطلاعات حساب شما</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 transition hover:border-red-500 hover:text-red-300"
          >
            خروج
          </button>
        </div>

        <dl className="mt-6 space-y-3 text-sm">
          <div className="flex justify-between gap-4 border-b border-zinc-800 pb-3">
            <dt className="text-zinc-400">شناسه</dt>
            <dd className="font-mono text-zinc-200">{user.id}</dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-zinc-800 pb-3">
            <dt className="text-zinc-400">ایمیل</dt>
            <dd className="text-zinc-200">{user.email}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-zinc-400">نام</dt>
            <dd className="text-zinc-200">{user.name ?? 'بدون نام'}</dd>
          </div>
        </dl>

        <form className="mt-6 space-y-3" onSubmit={handleUpdate}>
          <label className="block text-sm text-zinc-300" htmlFor="name">
            تغییر نام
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
            {saving ? 'در حال ذخیره…' : 'ذخیره نام'}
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
          بازگشت به خانه
        </Link>
      </section>
    </main>
  );
}
