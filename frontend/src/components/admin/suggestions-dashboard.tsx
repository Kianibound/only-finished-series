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
import { useOptimisticSearchParams } from '@/lib/use-optimistic-search-params';
import { Badge, Button, Card, MutedText, SectionTitle } from '@/components/ui';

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
  return (
    <Badge
      tone={
        status === 'PENDING'
          ? 'amber'
          : status === 'APPROVED'
            ? 'emerald'
            : 'red'
      }
      size="md"
      className="font-medium"
    >
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </Badge>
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
  // Filter state lives in the URL so Back/refresh keep it.
  const { params, updateParams } = useOptimisticSearchParams();
  const filterParam = params.get('status');
  const filter: AdminSuggestionFilter = (
    ['all', 'pending', 'approved', 'rejected'] as const
  ).includes(filterParam as AdminSuggestionFilter)
    ? (filterParam as AdminSuggestionFilter)
    : 'pending';

  function setFilter(value: AdminSuggestionFilter) {
    updateParams({ status: value === 'pending' ? undefined : value });
  }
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
        <div className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:flex-wrap md:overflow-visible">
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
          <MutedText>Loading suggestions…</MutedText>
        ) : data && data.items.length > 0 ? (
          data.items.map((item) => {
            const href = tmdbHref(item);

            return (
              <Card as="article" padding="lg" key={item.id}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <SectionTitle className="text-zinc-100">
                        {item.name}
                      </SectionTitle>
                      <StatusBadge status={item.status} />
                    </div>
                    <MutedText className="mt-2">
                      End year: {item.endYear ?? '—'} · Submitted{' '}
                      {formatDate(item.createdAt)}
                    </MutedText>
                    {item.importedAt ? (
                      <p className="mt-1 text-sm text-emerald-300">
                        Imported {formatDate(item.importedAt)}
                      </p>
                    ) : null}
                    {item.status === 'REJECTED' && item.reviewedAt ? (
                      <p className="mt-1 text-sm text-zinc-400">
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
                        <MutedText size="xs" as="span">
                          TMDB {item.resolvedTmdbId}
                        </MutedText>
                      ) : null}
                    </div>
                  </div>

                  {item.status === 'PENDING' ? (
                    <div className="flex shrink-0 gap-2">
                      <Button
                        variant="primary"
                        size="md"
                        type="button"
                        onClick={() => void handleApprove(item)}
                        disabled={busyId === item.id}
                      >
                        {busyId === item.id ? 'Working…' : 'Approve'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="md"
                        hoverTone="red"
                        type="button"
                        onClick={() => setRejectTarget(item)}
                        disabled={busyId === item.id}
                      >
                        Reject
                      </Button>
                    </div>
                  ) : null}
                </div>
              </Card>
            );
          })
        ) : (
          <Card padding="lg" className="text-sm text-zinc-400">
            No {filter === 'all' ? '' : filter} suggestions found.
          </Card>
        )}
      </div>

      {data && data.totalPages > 1 ? (
        <MutedText as="div" className="mt-4 flex items-center justify-between">
          <Button
            variant="ghost"
            size="sm"
            hoverTone="emerald"
            type="button"
            onClick={() => void load(page - 1)}
            disabled={page <= 1 || loading}
          >
            Previous
          </Button>
          <span>
            Page {data.page} of {data.totalPages}
          </span>
          <Button
            variant="ghost"
            size="sm"
            hoverTone="emerald"
            type="button"
            onClick={() => void load(page + 1)}
            disabled={page >= data.totalPages || loading}
          >
            Next
          </Button>
        </MutedText>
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
