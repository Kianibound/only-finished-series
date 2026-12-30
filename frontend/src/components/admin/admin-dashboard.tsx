'use client';

import Image from 'next/image';
import { imageUrl, seriesArtworkPreloadProps } from '@/lib/images';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiFetch } from '@/lib/api-client';
import {
  fetchAdminComments,
  setAdminCommentHidden,
  type AdminCommentFilter,
  type AdminCommentItem,
  type AdminCommentsResponse,
} from '@/lib/admin-api';
import { buildSeriesSlugFromSeries } from '@/lib/series-slug';
import { useOptimisticSearchParams } from '@/lib/use-optimistic-search-params';
import { ConfirmModal } from '@/components/confirm-modal';
import { Toast } from '@/components/toast';
import {
  Badge,
  Button,
  Card,
  Dropdown,
  MutedText,
  cardClasses,
} from '@/components/ui';

interface AdminCommentsTabProps {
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

// Below the md breakpoint the detail renders inline under the list, so
// scrolling is how the user moves between the two.
function isMobileLayout(): boolean {
  return window.matchMedia('(max-width: 767px)').matches;
}

function scrollElementIntoView(
  id: string,
  block: ScrollLogicalPosition = 'start',
) {
  const reduceMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  ).matches;

  document
    .getElementById(id)
    ?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block });
}

function StatusBadge({
  children,
  tone,
}: {
  children: string;
  tone: 'red' | 'amber' | 'zinc';
}) {
  return (
    <Badge
      tone={tone === 'zinc' ? 'default' : tone}
      size="md"
      className="font-medium"
    >
      {children}
    </Badge>
  );
}

export function AdminCommentsTab({ adminPath }: AdminCommentsTabProps) {
  const router = useRouter();
  // Filter state lives in the URL so Back/refresh keep it
  // (optimistically, see useOptimisticSearchParams).
  const { params, updateParams } = useOptimisticSearchParams();
  const filterParam = params.get('filter');
  const filter: AdminCommentFilter = (
    ['all', 'reported', 'hidden', 'series'] as const
  ).includes(filterParam as AdminCommentFilter)
    ? (filterParam as AdminCommentFilter)
    : 'all';
  const seriesParam = Number(params.get('series'));
  const seriesId =
    filter === 'series' && Number.isFinite(seriesParam) && seriesParam > 0
      ? seriesParam
      : undefined;

  function setFilter(value: AdminCommentFilter) {
    updateParams({
      filter: value === 'all' ? undefined : value,
      series:
        value === 'series' ? (params.get('series') ?? undefined) : undefined,
    });
  }
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminCommentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminCommentItem | null>(
    null,
  );
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deletedToastVisible, setDeletedToastVisible] = useState(false);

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
      setDeletedToastVisible(true);
    } catch {
      setError('Could not delete the comment.');
    } finally {
      setBusyId(null);
    }
  }

  const dismissDeletedToast = useCallback(() => {
    setDeletedToastVisible(false);
  }, []);

  function selectComment(id: number) {
    setSelectedId(id);

    // On mobile the detail renders below the list — bring it into view.
    if (isMobileLayout()) {
      window.setTimeout(() => scrollElementIntoView('admin-comment-detail'), 0);
    }
  }

  function backToList() {
    const id = selectedId;
    setSelectedId(null);

    if (id !== null && isMobileLayout()) {
      window.setTimeout(
        () => scrollElementIntoView(`admin-comment-${id}`, 'center'),
        0,
      );
    }
  }

  function commentSnippet(body: string): string {
    const text = body.replace(/\s+/g, ' ').trim();

    return text.length > 80 ? `${text.slice(0, 80)}…` : text;
  }

  function handleSeriesFilter(value: string) {
    if (!value) {
      updateParams({ filter: undefined, series: undefined });
      return;
    }

    updateParams({ filter: 'series', series: value });
  }

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:flex-wrap md:overflow-visible">
          {(
            Object.entries(FILTER_LABELS) as [
              Exclude<AdminCommentFilter, 'series'>,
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
          <Dropdown
            label="Filter by series"
            value={filter === 'series' ? String(seriesId ?? '') : ''}
            options={[
              { value: '', label: 'By series…' },
              ...(data?.seriesOptions.map((option) => ({
                value: String(option.tmdbId),
                label: option.title,
              })) ?? []),
            ]}
            onChange={handleSeriesFilter}
            className="w-[200px] shrink-0"
          />
        </div>

        <p className="shrink-0 text-xs text-zinc-400">
          {data?.counts.all ?? 0} total · {data?.counts.reported ?? 0} reported
          · {data?.counts.hidden ?? 0} hidden
        </p>
      </div>

      {error ? (
        <p
          className="mt-3 rounded-lg bg-red-950/50 px-3 py-2 text-sm text-red-300"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <div className="mt-4 grid gap-4 md:grid-cols-[minmax(420px,480px)_minmax(0,1fr)]">
        <section>
          <div className="space-y-3">
            {loading ? (
              <MutedText>Loading comments…</MutedText>
            ) : data && data.items.length > 0 ? (
              data.items.map((comment) => (
                <button
                  key={comment.id}
                  id={`admin-comment-${comment.id}`}
                  type="button"
                  onClick={() => selectComment(comment.id)}
                  className={`block w-full rounded-xl border p-4 text-left transition ${
                    selectedId === comment.id
                      ? 'border-emerald-500 bg-zinc-900'
                      : 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-base font-semibold text-zinc-100">
                      {comment.user.name ?? 'Reader'}
                    </span>
                    <MutedText size="xs" as="span" className="shrink-0">
                      {formatDate(comment.createdAt)}
                    </MutedText>
                  </div>
                  <p className="mt-2 line-clamp-3 text-base leading-6 text-zinc-300">
                    {comment.body}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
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
                    <MutedText as="span" className="truncate">
                      {comment.series.title}
                    </MutedText>
                  </div>
                </button>
              ))
            ) : (
              <Card padding="lg" className="text-sm text-zinc-400">
                No comments found.
              </Card>
            )}
          </div>

          {data && data.totalPages > 1 ? (
            <MutedText
              as="div"
              className="mt-4 flex items-center justify-between"
            >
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
                Page {page} of {data.totalPages}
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
        </section>

        <section
          id="admin-comment-detail"
          className={selected ? undefined : 'hidden md:block'}
        >
          {selected ? (
            <article className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 md:sticky md:top-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-words text-base font-semibold text-zinc-100">
                    {selected.user.name ?? 'Reader'}
                  </p>
                  <p className="text-sm text-zinc-400">
                    {formatDate(selected.createdAt)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="lg"
                  type="button"
                  onClick={backToList}
                  className="shrink-0 md:hidden"
                >
                  Back to list
                </Button>
              </div>

              <a
                href={`/series/${buildSeriesSlugFromSeries(
                  selected.series.originalTitle,
                  selected.series.title,
                  selected.series.tmdbId,
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                {...seriesArtworkPreloadProps(selected.series)}
                className={`${cardClasses('default', 'sm')} mt-4 flex max-w-full items-center gap-3 text-zinc-200 transition hover:border-emerald-500`}
              >
                <span className="relative h-16 w-11 shrink-0 overflow-hidden rounded-md bg-zinc-800">
                  {selected.series.posterPath ? (
                    <Image
                      decoding="async"
                      src={imageUrl(selected.series.posterPath, 'thumb') ?? ''}
                      unoptimized
                      loading="lazy"
                      alt=""
                      fill
                      sizes="44px"
                      className="object-cover"
                    />
                  ) : null}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {selected.series.title}
                  </span>
                  <MutedText size="xs" as="span">
                    Open series page
                  </MutedText>
                </span>
              </a>

              <p className="mt-4 whitespace-pre-wrap break-words text-base leading-7 text-zinc-200">
                {selected.body}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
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

              <div className="mt-5 flex flex-wrap gap-2">
                <Button
                  variant="warning"
                  size="md"
                  type="button"
                  onClick={() => void toggleHidden(selected)}
                  disabled={busyId === selected.id}
                >
                  {selected.isHidden ? 'Unhide' : 'Hide'}
                </Button>
                <Button
                  variant="danger"
                  size="md"
                  type="button"
                  onClick={() => setDeleteTarget(selected)}
                  disabled={busyId === selected.id}
                >
                  Delete
                </Button>
              </div>
            </article>
          ) : (
            <p className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6 text-sm text-zinc-400">
              Select a comment to review it.
            </p>
          )}
        </section>
      </div>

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

      <Toast
        open={deletedToastVisible}
        message="Comment deleted"
        onDismiss={dismissDeletedToast}
      />
    </>
  );
}
