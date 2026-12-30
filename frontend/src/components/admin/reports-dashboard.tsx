'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api-client';
import {
  dismissAdminReport,
  fetchAdminReports,
  hideAdminReport,
  type AdminReportFilter,
  type AdminReportItem,
  type AdminReportStatus,
  type AdminReportsResponse,
} from '@/lib/reports-api';
import { ConfirmModal } from '@/components/confirm-modal';
import { useOptimisticSearchParams } from '@/lib/use-optimistic-search-params';
import { Badge, Button, Card, MutedText, SectionTitle } from '@/components/ui';

interface ReportsTabProps {
  adminPath: string;
}

const FILTER_LABELS: Record<Exclude<AdminReportFilter, 'all'>, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  dismissed: 'Dismissed',
};

const REASON_LABELS: Record<string, string> = {
  CANCELED_NOT_ENDED: "It's canceled, not ended",
  STATUS_TBD: 'Status is to be determined',
  MORE_SEASONS_COMING: 'It has more seasons coming',
  NEW_EPISODES_AIRING: 'New episodes are airing',
  OTHER: 'Other',
};

function formatDate(value: string): string {
  return new Date(value).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  });
}

function StatusBadge({ status }: { status: AdminReportStatus }) {
  return (
    <Badge
      tone={
        status === 'PENDING'
          ? 'amber'
          : status === 'CONFIRMED'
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

function AutoVerdictBadge({
  autoVerdict,
}: {
  autoVerdict: AdminReportItem['autoVerdict'];
}) {
  return (
    <Badge
      tone={autoVerdict === 'CONFIRMED' ? 'emerald' : 'default'}
      size="md"
      className="font-medium"
    >
      {autoVerdict === 'CONFIRMED'
        ? 'Auto-verdict: running'
        : 'Auto-verdict: inconclusive'}
    </Badge>
  );
}

export function ReportsTab({ adminPath }: ReportsTabProps) {
  const router = useRouter();
  // Filter state lives in the URL so Back/refresh keep it.
  const { params, updateParams } = useOptimisticSearchParams();
  const filterParam = params.get('status');
  const filter: AdminReportFilter = (
    ['all', 'pending', 'confirmed', 'dismissed'] as const
  ).includes(filterParam as AdminReportFilter)
    ? (filterParam as AdminReportFilter)
    : 'pending';

  function setFilter(value: AdminReportFilter) {
    updateParams({ status: value === 'pending' ? undefined : value });
  }
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<{
    item: AdminReportItem;
    action: 'hide' | 'dismiss';
  } | null>(null);

  const load = useCallback(
    async (nextPage: number) => {
      setLoading(true);
      setError(null);

      try {
        const result = await fetchAdminReports({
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

        setError('Could not load reports.');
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

  async function handleConfirmAction() {
    if (!confirmTarget) {
      return;
    }

    const { item, action } = confirmTarget;
    setBusyId(item.id);
    setError(null);
    setNotice(null);

    try {
      if (action === 'hide') {
        await hideAdminReport(item.id);
        setNotice(`Hid "${item.series.title}".`);
      } else {
        await dismissAdminReport(item.id);
        setNotice(`Dismissed the report for "${item.series.title}".`);
      }

      setConfirmTarget(null);
      await load(page);
    } catch (error) {
      setError(
        error instanceof ApiError
          ? error.message
          : 'Could not update this report.',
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
              Exclude<AdminReportFilter, 'all'>,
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
          {data?.counts.pending ?? 0} pending · {data?.counts.confirmed ?? 0}{' '}
          confirmed · {data?.counts.dismissed ?? 0} dismissed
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
          <MutedText>Loading reports…</MutedText>
        ) : data && data.items.length > 0 ? (
          data.items.map((item) => (
            <Card as="article" padding="lg" key={item.id}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <SectionTitle className="text-zinc-100">
                      {item.series.title}
                    </SectionTitle>
                    <StatusBadge status={item.status} />
                    <AutoVerdictBadge autoVerdict={item.autoVerdict} />
                  </div>
                  <MutedText className="mt-2">
                    Reported by{' '}
                    {item.reporter
                      ? (item.reporter.name ?? item.reporter.email)
                      : 'Guest'}{' '}
                    · {formatDate(item.createdAt)}
                  </MutedText>
                  {item.reason ? (
                    <p className="mt-1 text-sm text-zinc-200">
                      Reason:{' '}
                      <span className="font-medium">
                        {REASON_LABELS[item.reason] ?? item.reason}
                      </span>
                    </p>
                  ) : null}
                  {item.email ? (
                    <p className="mt-1 text-sm text-zinc-400">
                      Reporter email:{' '}
                      <a
                        href={`mailto:${item.email}`}
                        className="font-medium text-emerald-300 hover:text-emerald-200"
                      >
                        {item.email}
                      </a>
                    </p>
                  ) : null}
                  {item.series.hidden ? (
                    <p className="mt-1 text-sm text-amber-300">
                      Hidden from browse, search and home.
                    </p>
                  ) : null}
                  {item.resolvedAt ? (
                    <p className="mt-1 text-sm text-zinc-400">
                      Resolved {formatDate(item.resolvedAt)}
                    </p>
                  ) : null}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <a
                      href={`https://www.themoviedb.org/tv/${item.tmdbId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-950/40 px-3 py-1.5 text-sm font-medium text-emerald-300 transition hover:border-emerald-500 hover:text-emerald-200"
                    >
                      TMDB Link ↗
                    </a>
                    <MutedText size="xs" as="span">
                      TMDB {item.tmdbId} · {item.series.status}
                    </MutedText>
                  </div>
                </div>

                {item.status === 'PENDING' ? (
                  <div className="flex shrink-0 gap-2">
                    <Button
                      variant="warning"
                      size="md"
                      type="button"
                      onClick={() => setConfirmTarget({ item, action: 'hide' })}
                      disabled={busyId === item.id}
                    >
                      Hide series
                    </Button>
                    <Button
                      variant="ghost"
                      size="md"
                      hoverTone="red"
                      type="button"
                      onClick={() =>
                        setConfirmTarget({ item, action: 'dismiss' })
                      }
                      disabled={busyId === item.id}
                    >
                      Dismiss
                    </Button>
                  </div>
                ) : null}
              </div>
            </Card>
          ))
        ) : (
          <Card padding="lg" className="text-sm text-zinc-400">
            No {filter === 'all' ? '' : filter} reports found.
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
        open={confirmTarget !== null}
        title={
          confirmTarget?.action === 'hide' ? 'Hide series' : 'Dismiss report'
        }
        message={
          confirmTarget
            ? confirmTarget.action === 'hide'
              ? `Hide "${confirmTarget.item.series.title}"? It will disappear from browse, search and home, and its detail page will return 404. Watchlist, watched marks, verdicts and comments stay untouched.`
              : `Dismiss the report for "${confirmTarget.item.series.title}"? The series stays visible.`
            : ''
        }
        confirmLabel={
          confirmTarget?.action === 'hide' ? 'Hide series' : 'Dismiss'
        }
        busy={confirmTarget !== null && busyId === confirmTarget.item.id}
        onConfirm={() => void handleConfirmAction()}
        onCancel={() => setConfirmTarget(null)}
      />
    </>
  );
}
