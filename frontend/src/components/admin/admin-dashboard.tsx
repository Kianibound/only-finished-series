'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, apiFetch } from '@/lib/api-client';
import {
  fetchAdminComments,
  setAdminCommentHidden,
  type AdminCommentFilter,
  type AdminCommentItem,
  type AdminCommentsResponse,
} from '@/lib/admin-api';
import { TMDB_POSTER_BASE } from '@/lib/series-api';
import { buildSeriesSlugFromSeries } from '@/lib/series-slug';
import { BackToHome } from '@/components/back-to-home';
import { ConfirmModal } from '@/components/confirm-modal';
import { SiteHeader } from '@/components/site-header';
import { logout } from '@/lib/logout';

interface AdminDashboardProps {
  adminPath: string;
}

const FILTER_LABELS: Record<Exclude<AdminCommentFilter, 'series'>, string> = {
  all: 'All',
  reported: 'Reported',
  hidden: 'Hidden',
};

function formatDate(value: string): string {
  return new Date(value).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  });
}

function StatusBadge({
  children,
  tone,
}: {
  children: string;
  tone: 'red' | 'amber' | 'zinc';
}) {
  const classes =
    tone === 'red'
      ? 'border-red-800 bg-red-950/60 text-red-300'
      : tone === 'amber'
        ? 'border-amber-800 bg-amber-950/60 text-amber-300'
        : 'border-zinc-700 bg-zinc-800 text-zinc-300';

  return (
    <span className={`rounded-full border px-2 py-0.5 text-xs ${classes}`}>
      {children}
    </span>
  );
}

export function AdminDashboard({ adminPath }: AdminDashboardProps) {
  const router = useRouter();
  const [filter, setFilter] = useState<AdminCommentFilter>('all');
  const [seriesId, setSeriesId] = useState<number | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminCommentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminCommentItem | null>(
    null,
  );
  const [busyId, setBusyId] = useState<number | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);

    try {
      await logout();
      router.push('/');
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  const load = useCallback(
    async (nextPage: number) => {
      setLoading(true);
      setError(null);

      try {
        const result = await fetchAdminComments({
          filter,
          series: filter === 'series' ? seriesId : undefined,
          page: nextPage,
        });
        setData(result);
        setPage(nextPage);
        setSelectedId((current) =>
          current !== null && result.items.some((item) => item.id === current)
            ? current
            : (result.items[0]?.id ?? null),
        );
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) {
          router.replace('/');
          return;
        }

        if (error instanceof ApiError && error.status === 401) {
          router.replace(`/${adminPath}`);
          return;
        }

        setError('Could not load comments.');
      } finally {
        setLoading(false);
      }
    },
    [adminPath, filter, router, seriesId],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void load(1);
    }, 0);

    return () => clearTimeout(timer);
  }, [load]);

  const selected = data?.items.find((item) => item.id === selectedId) ?? null;

  async function toggleHidden(comment: AdminCommentItem) {
    setBusyId(comment.id);
    setError(null);

    try {
      await setAdminCommentHidden(comment.id, !comment.isHidden);
      await load(page);
    } catch {
      setError('Could not update the comment.');
    } finally {
      setBusyId(null);
    }
  }

  async function remove(comment: AdminCommentItem) {
    setBusyId(comment.id);
    setError(null);

    try {
      await apiFetch<{ success: true }>(`/comments/${comment.id}`, {
        method: 'DELETE',
      });
      await load(page);
    } catch {
      setError('Could not delete the comment.');
    } finally {
      setBusyId(null);
    }
  }

  function commentSnippet(body: string): string {
    const text = body.replace(/\s+/g, ' ').trim();

    return text.length > 80 ? `${text.slice(0, 80)}…` : text;
  }

  function handleSeriesFilter(event: FormEvent<HTMLSelectElement>) {
    const value = event.currentTarget.value;

    if (!value) {
      setFilter('all');
      setSeriesId(undefined);
      return;
    }

    setFilter('series');
    setSeriesId(Number(value));
  }

  return (
    <div className="min-h-screen bg-zinc-950">
      <SiteHeader authRequired />

      <main className="mx-auto grid max-w-7xl gap-4 px-4 py-6 md:grid-cols-[380px_1fr]">
        <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2">
          <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
            Comment moderation
          </h1>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-xs text-zinc-400">
              {data?.counts.all ?? 0} total · {data?.counts.reported ?? 0}{' '}
              reported · {data?.counts.hidden ?? 0} hidden
            </p>
            <Link
              href={`/${adminPath}/suggestions`}
              className="rounded-lg border border-emerald-700 bg-emerald-950/40 px-4 py-2 text-sm font-medium text-emerald-300 transition hover:border-emerald-500 hover:text-emerald-200"
            >
              Suggestions
            </Link>
            <BackToHome variant="inline" label="Home" />
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-red-500 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loggingOut ? 'Logging out…' : 'Logout'}
            </button>
          </div>
        </div>

        <section>
          <div className="flex flex-wrap gap-2">
            {(
              Object.entries(FILTER_LABELS) as [
                Exclude<AdminCommentFilter, 'series'>,
                string,
              ][]
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setSeriesId(undefined);
                  setFilter(value);
                }}
                className={`rounded-lg border px-3 py-1.5 text-sm transition ${
                  filter === value
                    ? 'border-emerald-500 bg-emerald-950/40 text-emerald-300'
                    : 'border-zinc-700 text-zinc-300 hover:border-zinc-500'
                }`}
              >
                {label}
              </button>
            ))}

            <select
              aria-label="Filter by series"
              value={filter === 'series' ? String(seriesId ?? '') : ''}
              onChange={handleSeriesFilter}
              className="max-w-[180px] rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-200 outline-none focus:border-emerald-500"
            >
              <option value="">By series…</option>
              {data?.seriesOptions.map((option) => (
                <option key={option.tmdbId} value={option.tmdbId}>
                  {option.title}
                </option>
              ))}
            </select>
          </div>

          {error ? (
            <p
              className="mt-3 rounded-lg bg-red-950/50 px-3 py-2 text-sm text-red-300"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <div className="mt-4 space-y-2">
            {loading ? (
              <p className="text-sm text-zinc-400">Loading comments…</p>
            ) : data && data.items.length > 0 ? (
              data.items.map((comment) => (
                <button
                  key={comment.id}
                  type="button"
                  onClick={() => setSelectedId(comment.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    selectedId === comment.id
                      ? 'border-emerald-500 bg-zinc-900'
                      : 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-zinc-200">
                      {comment.user.name ?? 'Reader'}
                    </span>
                    <span className="shrink-0 text-xs text-zinc-500">
                      {formatDate(comment.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-zinc-300">
                    {comment.body}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {comment.isHidden ? (
                      <StatusBadge tone="red">Hidden</StatusBadge>
                    ) : null}
                    {comment.reports > 0 ? (
                      <StatusBadge tone="amber">
                        {`${comment.reports} reports`}
                      </StatusBadge>
                    ) : null}
                    {comment.isSpoiler ? (
                      <StatusBadge tone="zinc">Spoiler</StatusBadge>
                    ) : null}
                    <span className="truncate text-xs text-zinc-500">
                      {comment.series.title}
                    </span>
                  </div>
                </button>
              ))
            ) : (
              <p className="text-sm text-zinc-400">No comments found.</p>
            )}
          </div>

          {data && data.totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-between text-sm text-zinc-400">
              <button
                type="button"
                onClick={() => void load(page - 1)}
                disabled={page <= 1 || loading}
                className="rounded-lg border border-zinc-700 px-3 py-1.5 transition hover:border-emerald-500 disabled:opacity-50"
              >
                Previous
              </button>
              <span>
                Page {page} of {data.totalPages}
              </span>
              <button
                type="button"
                onClick={() => void load(page + 1)}
                disabled={page >= data.totalPages || loading}
                className="rounded-lg border border-zinc-700 px-3 py-1.5 transition hover:border-emerald-500 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          ) : null}
        </section>

        <section
          className={
            selected
              ? 'fixed inset-0 z-40 overflow-y-auto bg-zinc-950 p-4 md:static md:z-auto md:bg-transparent md:p-0'
              : 'hidden md:block'
          }
        >
          {selected ? (
            <article className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 md:sticky md:top-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-zinc-200">
                    {selected.user.name ?? 'Reader'}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {formatDate(selected.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="rounded-lg border border-zinc-700 px-3 py-1 text-xs text-zinc-300 md:hidden"
                >
                  Close
                </button>
              </div>

              <a
                href={`/series/${buildSeriesSlugFromSeries(
                  selected.series.originalTitle,
                  selected.series.title,
                  selected.series.tmdbId,
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex max-w-full items-center gap-2 rounded-lg border border-zinc-700 px-2 py-1 text-xs text-zinc-300 transition hover:border-emerald-500"
              >
                <span className="relative h-9 w-6 shrink-0 overflow-hidden rounded bg-zinc-800">
                  {selected.series.posterPath ? (
                    <Image
                      src={`${TMDB_POSTER_BASE}${selected.series.posterPath}`}
                      alt=""
                      fill
                      sizes="24px"
                      className="object-cover"
                    />
                  ) : null}
                </span>
                <span className="truncate">{selected.series.title}</span>
              </a>

              <p className="mt-3 whitespace-pre-wrap text-sm text-zinc-200">
                {selected.body}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {selected.isHidden ? (
                  <StatusBadge tone="red">Hidden</StatusBadge>
                ) : null}
                {selected.reports > 0 ? (
                  <StatusBadge tone="amber">
                    {`${selected.reports} reports`}
                  </StatusBadge>
                ) : null}
                {selected.isSpoiler ? (
                  <StatusBadge tone="zinc">Spoiler</StatusBadge>
                ) : null}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void toggleHidden(selected)}
                  disabled={busyId === selected.id}
                  className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-200 transition hover:border-emerald-500 disabled:opacity-50"
                >
                  {selected.isHidden ? 'Unhide' : 'Hide'}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(selected)}
                  disabled={busyId === selected.id}
                  className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 transition hover:border-red-500 hover:text-red-300 disabled:opacity-50"
                >
                  Delete
                </button>
              </div>
            </article>
          ) : (
            <p className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6 text-sm text-zinc-400">
              Select a comment to review it.
            </p>
          )}
        </section>
      </main>

      <ConfirmModal
        open={deleteTarget !== null}
        title="Delete comment"
        message={
          deleteTarget
            ? `Delete this comment by ${
                deleteTarget.user.name ?? 'Reader'
              }: “${commentSnippet(deleteTarget.body)}”. This cannot be undone.`
            : ''
        }
        busy={deleteTarget !== null && busyId === deleteTarget.id}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const target = deleteTarget;

          if (!target) {
            return;
          }

          setDeleteTarget(null);
          void remove(target);
        }}
      />
    </div>
  );
}
