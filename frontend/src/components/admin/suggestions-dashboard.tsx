'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api-client';
import {
  approveAdminSuggestion,
  fetchAdminSuggestions,
  rejectAdminSuggestion,
  type AdminSuggestionFilter,
  type AdminSuggestionItem,
  type AdminSuggestionStatus,
  type AdminSuggestionsResponse,
} from '@/lib/suggestions-api';
import { ConfirmModal } from '@/components/confirm-modal';

interface SuggestionsTabProps {
  adminPath: string;
}

const FILTER_LABELS: Record<Exclude<AdminSuggestionFilter, 'all'>, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

function formatDate(value: string): string {
  return new Date(value).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  });
}

function StatusBadge({ status }: { status: AdminSuggestionStatus }) {
  const classes =
    status === 'PENDING'
      ? 'border-amber-800 bg-amber-950/60 text-amber-300'
      : status === 'APPROVED'
        ? 'border-emerald-800 bg-emerald-950/60 text-emerald-300'
        : 'border-red-800 bg-red-950/60 text-red-300';

  return (
    <span
      className={`rounded-full border px-2.5 py-1 text-xs font-medium ${classes}`}
    >
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </span>
  );
}

function tmdbHref(item: AdminSuggestionItem): string | null {
  if (item.resolvedTmdbId) {
    return `https://www.themoviedb.org/tv/${item.resolvedTmdbId}`;
  }

  const ref = item.tmdbRef?.trim();

  if (!ref) {
    return null;
  }

  if (/^https?:\/\//i.test(ref)) {
    return ref;
  }

  const match = /(\d{1,10})/.exec(ref);

  return match ? `https://www.themoviedb.org/tv/${match[1]}` : null;
}

export function SuggestionsTab({ adminPath }: SuggestionsTabProps) {
  const router = useRouter();
  const [filter, setFilter] = useState<AdminSuggestionFilter>('pending');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminSuggestionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminSuggestionItem | null>(
    null,
  );

  const load = useCallback(
    async (nextPage: number) => {
      setLoading(true);
      setError(null);

      try {
        const result = await fetchAdminSuggestions({
          status: filter,
          page: nextPage,
        });
        setData(result);
        setPage(nextPage);
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) {
          router.replace('/');
          return;
        }

        if (error instanceof ApiError && error.status === 401) {
          router.replace(`/${adminPath}`);
          return;
        }

        setError('Could not load suggestions.');
      } finally {
        setLoading(false);
      }
    },
    [adminPath, filter, router],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void load(1);
    }, 0);

    return () => clearTimeout(timer);
  }, [load]);

  async function handleApprove(item: AdminSuggestionItem) {
    setBusyId(item.id);
    setError(null);
    setNotice(null);

    try {
      const result = await approveAdminSuggestion(item.id);
      setNotice(`Imported TMDB series ${result.tmdbId}.`);
      await load(page);
    } catch (error) {
      setError(
        error instanceof ApiError
          ? error.message
          : 'Could not approve this suggestion.',
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(item: AdminSuggestionItem) {
    setBusyId(item.id);
    setError(null);
    setNotice(null);

    try {
      await rejectAdminSuggestion(item.id);
      setRejectTarget(null);
      setNotice(`Rejected "${item.name}".`);
      await load(page);
    } catch (error) {
      setError(
        error instanceof ApiError
          ? error.message
          : 'Could not reject this suggestion.',
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1">
          {(
            Object.entries(FILTER_LABELS) as [
              Exclude<AdminSuggestionFilter, 'all'>,
              string,
            ][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={`shrink-0 rounded-lg border px-4 py-2 text-sm font-medium transition ${
                filter === value
                  ? 'border-emerald-500 bg-emerald-950/40 text-emerald-300'
                  : 'border-zinc-700 text-zinc-300 hover:border-zinc-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <p className="shrink-0 text-xs text-zinc-400">
          {data?.counts.pending ?? 0} pending · {data?.counts.approved ?? 0}{' '}
          approved · {data?.counts.rejected ?? 0} rejected
        </p>
      </div>

      {notice ? (
        <p
          className="mt-3 rounded-lg border border-emerald-900/60 bg-emerald-950/40 px-3 py-2 text-sm text-emerald-300"
          role="status"
        >
          {notice}
        </p>
      ) : null}

      {error ? (
        <p
          className="mt-3 rounded-lg border border-red-900/60 bg-red-950/50 px-3 py-2 text-sm text-red-300"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <div className="mt-4 space-y-3">
        {loading ? (
          <p className="text-sm text-zinc-400">Loading suggestions…</p>
        ) : data && data.items.length > 0 ? (
          data.items.map((item) => {
            const href = tmdbHref(item);

            return (
              <article
                key={item.id}
                className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-zinc-100">
                        {item.name}
                      </h2>
                      <StatusBadge status={item.status} />
                    </div>
                    <p className="mt-2 text-sm text-zinc-400">
                      End year: {item.endYear ?? '—'} · Submitted{' '}
                      {formatDate(item.createdAt)}
                    </p>
                    {item.importedAt ? (
                      <p className="mt-1 text-sm text-emerald-300">
                        Imported {formatDate(item.importedAt)}
                      </p>
                    ) : null}
                    {item.status === 'REJECTED' && item.reviewedAt ? (
                      <p className="mt-1 text-sm text-zinc-500">
                        Reviewed {formatDate(item.reviewedAt)}
                      </p>
                    ) : null}

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-950/40 px-3 py-1.5 text-sm font-medium text-emerald-300 transition hover:border-emerald-500 hover:text-emerald-200"
                        >
                          TMDB Link ↗
                        </a>
                      ) : item.tmdbRef ? (
                        <span className="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm text-zinc-400">
                          TMDB: {item.tmdbRef}
                        </span>
                      ) : null}
                      {item.resolvedTmdbId ? (
                        <span className="text-xs text-zinc-500">
                          TMDB {item.resolvedTmdbId}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {item.status === 'PENDING' ? (
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        onClick={() => void handleApprove(item)}
                        disabled={busyId === item.id}
                        className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {busyId === item.id ? 'Working…' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectTarget(item)}
                        disabled={busyId === item.id}
                        className="rounded-lg border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-zinc-200 transition hover:border-red-500 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Reject
                      </button>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })
        ) : (
          <p className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 text-sm text-zinc-400">
            No {filter === 'all' ? '' : filter} suggestions found.
          </p>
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
            Page {data.page} of {data.totalPages}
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

      <ConfirmModal
        open={rejectTarget !== null}
        title="Reject suggestion"
        message={
          rejectTarget
            ? `Reject "${rejectTarget.name}"? This closes it without importing.`
            : ''
        }
        confirmLabel="Reject"
        busy={rejectTarget !== null && busyId === rejectTarget.id}
        onConfirm={() => {
          if (rejectTarget) {
            void handleReject(rejectTarget);
          }
        }}
        onCancel={() => setRejectTarget(null)}
      />
    </>
  );
}
