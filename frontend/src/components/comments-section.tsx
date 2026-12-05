'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '@/lib/api-client';
import {
  createComment,
  deleteComment,
  fetchComments,
  fetchMyVotes,
  reportComment,
  updateComment,
  voteComment,
} from '@/lib/comments-api';
import type { CommentVoteValue } from '@/lib/comments-api';
import type {
  CommentItem,
  PaginatedCommentsResponse,
} from '@/lib/series-detail-data';
import { useCurrentUser } from '@/lib/use-current-user';
import { TurnstileWidget } from '@/components/admin/turnstile-widget';
import { ConfirmModal } from '@/components/confirm-modal';
import { UserAvatar } from '@/components/user-avatar';

const PAGE_LIMIT = 20;
const COMMENT_MAX_LENGTH = 5000;

interface CommentsSectionProps {
  tmdbId: number;
  initialData: PaginatedCommentsResponse;
}

interface CommentCardProps {
  comment: CommentItem;
  canDelete: boolean;
  canEdit: boolean;
  canVote: boolean;
  autoEdit: boolean;
  deleting: boolean;
  myVote: CommentVoteValue | null;
  voting: boolean;
  reported: boolean;
  reporting: boolean;
  onDelete: (commentId: number) => void;
  onVote: (commentId: number, value: CommentVoteValue) => void;
  onReport: (commentId: number) => void;
  onEdit: (
    commentId: number,
    body: string,
    isSpoiler: boolean,
  ) => Promise<boolean>;
}

function ThumbsUpIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-5 w-5 fill-current"
    >
      <path d="M7 22H4a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3m0 10V12l4.9-8.1a1.5 1.5 0 0 1 2.7.9V9h4.2a2 2 0 0 1 2 2.4l-1.2 6A2 2 0 0 1 17.6 19H7z" />
    </svg>
  );
}

function ThumbsDownIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-5 w-5 fill-current"
    >
      <path d="M17 2h3a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-3m0-10v10l-4.9 8.1a1.5 1.5 0 0 1-2.7-.9V15H5.2a2 2 0 0 1-2-2.4l1.2-6A2 2 0 0 1 6.4 5H17z" />
    </svg>
  );
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  });
}

function actionErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return 'Please log in to comment.';
    }

    if (error.status === 429) {
      return 'You are commenting too fast. Please wait a minute.';
    }

    if (error.status === 403) {
      return error.message || 'You cannot vote on your own comment.';
    }

    if (error.status === 404) {
      return 'That comment no longer exists.';
    }

    if (error.status === 400) {
      return error.message || 'Your comment was rejected.';
    }
  }

  return 'Something went wrong. Please try again.';
}

function CommentCard({
  comment,
  canDelete,
  canEdit,
  canVote,
  autoEdit,
  deleting,
  myVote,
  voting,
  reported,
  reporting,
  onDelete,
  onVote,
  onReport,
  onEdit,
}: CommentCardProps) {
  const [revealed, setRevealed] = useState(false);
  const [editing, setEditing] = useState(autoEdit);
  const [draftBody, setDraftBody] = useState(comment.body);
  const [draftSpoiler, setDraftSpoiler] = useState(comment.isSpoiler);
  const [savingEdit, setSavingEdit] = useState(false);
  const isEdited =
    new Date(comment.updatedAt).getTime() -
      new Date(comment.createdAt).getTime() >
    1000;

  useEffect(() => {
    if (autoEdit) {
      document
        .getElementById(`comment-${comment.id}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [autoEdit, comment.id]);

  function startEditing() {
    setDraftBody(comment.body);
    setDraftSpoiler(comment.isSpoiler);
    setEditing(true);
  }

  async function saveEdit() {
    setSavingEdit(true);

    try {
      const saved = await onEdit(comment.id, draftBody, draftSpoiler);

      if (saved) {
        setEditing(false);
      }
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <article
      id={`comment-${comment.id}`}
      className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <UserAvatar userId={comment.user.id} size="xs" />
            <p className="text-sm font-medium text-zinc-200">
              {comment.user.name ?? 'Reader'}
            </p>
            {comment.isSpoiler ? (
              <span className="rounded-full border border-amber-800 bg-amber-950/50 px-2 py-0.5 text-xs text-amber-300">
                Contains spoilers
              </span>
            ) : null}
            {isEdited ? (
              <span className="text-xs text-zinc-500">Edited</span>
            ) : null}
          </div>
          <time dateTime={comment.createdAt} className="text-xs text-zinc-500">
            {formatDate(comment.createdAt)}
          </time>
        </div>
        <div className="flex items-center gap-3">
          {canEdit ? (
            <button
              type="button"
              onClick={startEditing}
              className="text-xs text-zinc-500 transition hover:text-emerald-300"
            >
              Edit
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => onReport(comment.id)}
            disabled={reported || reporting}
            className="text-xs text-zinc-500 transition hover:text-amber-300 disabled:cursor-default disabled:opacity-60"
          >
            {reported ? 'Reported' : reporting ? 'Reporting…' : 'Report'}
          </button>
          {canDelete ? (
            <button
              type="button"
              onClick={() => onDelete(comment.id)}
              disabled={deleting}
              className="text-xs text-zinc-500 transition hover:text-red-300 disabled:opacity-50"
            >
              {deleting ? 'Deleting…' : 'Delete'}
            </button>
          ) : null}
        </div>
      </div>

      {editing ? (
        <div className="mt-3 space-y-2">
          <textarea
            value={draftBody}
            onChange={(event) => setDraftBody(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                setEditing(false);
              }
            }}
            rows={3}
            maxLength={COMMENT_MAX_LENGTH}
            aria-label="Edit comment"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-3 text-sm text-zinc-100 outline-none focus:border-emerald-500"
          />
          <p
            className="mt-1 text-right text-xs text-zinc-500"
            aria-live="polite"
          >
            {draftBody.length} / {COMMENT_MAX_LENGTH}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-zinc-400">
              <input
                type="checkbox"
                checked={draftSpoiler}
                onChange={(event) => setDraftSpoiler(event.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
              Contains spoilers
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                disabled={savingEdit}
                className="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm text-zinc-300 transition hover:border-zinc-500 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void saveEdit()}
                disabled={savingEdit || draftBody.trim().length === 0}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {savingEdit ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      ) : comment.isSpoiler ? (
        <button
          type="button"
          onClick={() => setRevealed((current) => !current)}
          aria-label={
            revealed ? 'Hide spoiler comment' : 'Reveal spoiler comment'
          }
          className="mt-3 block w-full cursor-pointer text-left"
        >
          <span
            className={`block whitespace-pre-wrap text-sm text-zinc-300 ${
              revealed ? '' : 'select-none blur-sm'
            }`}
          >
            {comment.body}
          </span>
          <span className="mt-1 block text-xs text-amber-300">
            {revealed ? 'Click to hide' : 'Click to reveal'}
          </span>
        </button>
      ) : (
        <p className="mt-3 whitespace-pre-wrap text-sm text-zinc-300">
          {comment.body}
        </p>
      )}

      <div className="mt-4 flex items-center gap-5">
        <button
          type="button"
          onClick={() => onVote(comment.id, 'LIKE')}
          disabled={voting || !canVote}
          aria-pressed={myVote === 'LIKE'}
          aria-label={
            myVote === 'LIKE' ? 'Remove like from comment' : 'Like comment'
          }
          className={`flex flex-col items-center gap-0.5 text-xs transition disabled:cursor-not-allowed disabled:opacity-50 ${
            myVote === 'LIKE'
              ? 'text-emerald-400'
              : 'text-zinc-500 hover:text-zinc-300'
          }`}
        >
          <ThumbsUpIcon />
          <span>{comment.likes}</span>
        </button>
        <button
          type="button"
          onClick={() => onVote(comment.id, 'DISLIKE')}
          disabled={voting || !canVote}
          aria-pressed={myVote === 'DISLIKE'}
          aria-label={
            myVote === 'DISLIKE'
              ? 'Remove dislike from comment'
              : 'Dislike comment'
          }
          className={`flex flex-col items-center gap-0.5 text-xs transition disabled:cursor-not-allowed disabled:opacity-50 ${
            myVote === 'DISLIKE'
              ? 'text-red-400'
              : 'text-zinc-500 hover:text-zinc-300'
          }`}
        >
          <ThumbsDownIcon />
          <span>{comment.dislikes}</span>
        </button>
      </div>
    </article>
  );
}

export function CommentsSection({ tmdbId, initialData }: CommentsSectionProps) {
  const { user, loading: userLoading } = useCurrentUser();
  const [comments, setComments] = useState<CommentItem[]>(initialData.items);
  const [total, setTotal] = useState(initialData.total);
  const [page, setPage] = useState(initialData.page);
  const [totalPages, setTotalPages] = useState(initialData.totalPages);
  const [body, setBody] = useState('');
  const [spoilerOn, setSpoilerOn] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [posting, setPosting] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  const [reportedIds, setReportedIds] = useState<Record<number, true>>({});
  const [reportingId, setReportingId] = useState<number | null>(null);
  const [voteState, setVoteState] = useState<{
    userId: number;
    votes: Record<string, CommentVoteValue>;
  } | null>(null);
  const [votingId, setVotingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [autoEditId, setAutoEditId] = useState<number | null>(null);

  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get('editComment');

    if (!raw) {
      return;
    }

    const target = Number(raw);

    if (!Number.isInteger(target) || target <= 0) {
      return;
    }

    let cancelled = false;

    async function loadUntilFound(): Promise<void> {
      let items = initialData.items;
      let currentPage = initialData.page;
      let pages = initialData.totalPages;

      while (
        !items.some((comment) => comment.id === target) &&
        currentPage < pages
      ) {
        const result = await fetchComments(tmdbId, currentPage + 1);

        if (cancelled) {
          return;
        }

        const existing = new Set(items.map((comment) => comment.id));
        items = [
          ...items,
          ...result.items.filter((comment) => !existing.has(comment.id)),
        ];
        currentPage = result.page;
        pages = result.totalPages;
        setComments(items);
        setPage(currentPage);
        setTotalPages(pages);
      }

      if (!cancelled && items.some((comment) => comment.id === target)) {
        setAutoEditId(target);
        window.setTimeout(() => {
          document
            .getElementById(`comment-${target}`)
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 100);
      }
    }

    void loadUntilFound();

    return () => {
      cancelled = true;
    };
  }, [initialData, tmdbId]);

  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;
    const userId = user.id;

    fetchMyVotes(tmdbId)
      .then((votes) => {
        if (!cancelled) {
          setVoteState({ userId, votes });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setVoteState({ userId, votes: {} });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [tmdbId, user]);

  const myVotes = user && voteState?.userId === user.id ? voteState.votes : {};

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = body.trim();

    if (!trimmed) {
      return;
    }

    setPosting(true);
    setError(null);

    try {
      const comment = await createComment(tmdbId, trimmed, spoilerOn, {
        website: honeypot || undefined,
        turnstileToken: turnstileToken ?? undefined,
      });
      const nextTotal = total + 1;
      setComments((current) => [comment, ...current]);
      setTotal(nextTotal);
      setTotalPages(Math.max(1, Math.ceil(nextTotal / PAGE_LIMIT)));
      setBody('');
      setSpoilerOn(false);
      setHoneypot('');
      setTurnstileToken(null);
      setTurnstileResetKey((current) => current + 1);
    } catch (error) {
      setError(actionErrorMessage(error));
    } finally {
      setPosting(false);
    }
  }

  async function handleReport(commentId: number) {
    if (!user) {
      setError('Please log in to report comments.');
      return;
    }

    setReportingId(commentId);
    setError(null);

    try {
      await reportComment(commentId);
      setReportedIds((current) => ({ ...current, [commentId]: true }));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setError('Please log in to report comments.');
      } else if (error instanceof ApiError && error.status === 429) {
        setError('You are doing that too often. Please wait.');
      } else {
        setError(actionErrorMessage(error));
      }
    } finally {
      setReportingId(null);
    }
  }

  async function handleEdit(
    commentId: number,
    body: string,
    isSpoiler: boolean,
  ): Promise<boolean> {
    const trimmed = body.trim();

    if (!trimmed) {
      setError('Comment cannot be empty.');
      return false;
    }

    try {
      const updated = await updateComment(commentId, trimmed, isSpoiler);
      setComments((current) =>
        current.map((comment) =>
          comment.id === commentId
            ? {
                ...comment,
                body: updated.body,
                isSpoiler: updated.isSpoiler,
                updatedAt: updated.updatedAt,
              }
            : comment,
        ),
      );
      setError(null);

      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        setError(error.message || 'Your edit was rejected.');
      } else if (error instanceof ApiError && error.status === 403) {
        setError('You can only edit your own comments.');
      } else {
        setError(actionErrorMessage(error));
      }

      return false;
    }
  }

  async function handleVote(commentId: number, value: CommentVoteValue) {
    if (!user) {
      setError('Please log in to vote.');
      return;
    }

    const userId = user.id;
    setVotingId(commentId);
    setError(null);

    try {
      const result = await voteComment(commentId, value);
      setComments((current) =>
        current.map((comment) =>
          comment.id === commentId
            ? { ...comment, likes: result.likes, dislikes: result.dislikes }
            : comment,
        ),
      );
      setVoteState((current) => {
        const votes = {
          ...(current?.userId === userId ? current.votes : {}),
        };

        if (result.myVote) {
          votes[String(commentId)] = result.myVote;
        } else {
          delete votes[String(commentId)];
        }

        return { userId, votes };
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setError('Please log in to vote.');
      } else {
        setError(actionErrorMessage(error));
      }
    } finally {
      setVotingId(null);
    }
  }

  function handleDelete(commentId: number) {
    setPendingDeleteId(commentId);
  }

  async function confirmDelete() {
    if (pendingDeleteId === null) {
      return;
    }

    const commentId = pendingDeleteId;

    setDeletingId(commentId);
    setError(null);

    try {
      await deleteComment(commentId);
      setComments((current) =>
        current.filter((comment) => comment.id !== commentId),
      );
      setTotal((current) => Math.max(0, current - 1));
      setPendingDeleteId(null);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        setComments((current) =>
          current.filter((comment) => comment.id !== commentId),
        );
        setTotal((current) => Math.max(0, current - 1));
        setPendingDeleteId(null);
      } else {
        setError(actionErrorMessage(error));
      }
    } finally {
      setDeletingId(null);
    }
  }

  async function handleLoadMore() {
    setLoadingMore(true);
    setError(null);

    try {
      const result = await fetchComments(tmdbId, page + 1);
      setComments((current) => {
        const existing = new Set(current.map((comment) => comment.id));
        return [
          ...current,
          ...result.items.filter((comment) => !existing.has(comment.id)),
        ];
      });
      setPage(result.page);
      setTotal(result.total);
      setTotalPages(result.totalPages);
    } catch (error) {
      setError(actionErrorMessage(error));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section className="mt-12" aria-labelledby="comments-heading">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 id="comments-heading" className="text-2xl font-bold">
            Comments
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            {total} {total === 1 ? 'comment' : 'comments'}
          </p>
        </div>
      </div>

      {userLoading ? (
        <p className="mt-5 text-sm text-zinc-500">Checking login…</p>
      ) : user ? (
        <form className="mt-5 space-y-3" onSubmit={handleSubmit}>
          <label className="block text-sm text-zinc-300" htmlFor="comment-body">
            Add a comment
          </label>
          <textarea
            id="comment-body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={3}
            maxLength={COMMENT_MAX_LENGTH}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-3 text-sm text-zinc-100 outline-none placeholder:text-zinc-500 focus:border-emerald-500"
            placeholder="Share your thoughts…"
          />
          <p
            className="mt-1 text-right text-xs text-zinc-500"
            aria-live="polite"
          >
            {body.length} / {COMMENT_MAX_LENGTH}
          </p>

          <div
            className="absolute -left-[9999px] top-auto h-0 w-0 overflow-hidden"
            aria-hidden="true"
          >
            <label>
              Website
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(event) => setHoneypot(event.target.value)}
              />
            </label>
          </div>

          <TurnstileWidget
            onToken={setTurnstileToken}
            resetKey={turnstileResetKey}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-zinc-400">
              <input
                type="checkbox"
                checked={spoilerOn}
                onChange={(event) => setSpoilerOn(event.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
              Contains spoilers
            </label>
            <button
              type="submit"
              disabled={posting || body.trim().length === 0}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {posting ? 'Posting…' : 'Post comment'}
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-5 rounded-xl border border-zinc-800 bg-zinc-900/50 px-4 py-3 text-sm text-zinc-400">
          <Link
            href="/auth/login"
            className="text-emerald-400 hover:text-emerald-300"
          >
            Log in
          </Link>{' '}
          to join the conversation.
        </p>
      )}

      {error ? (
        <p
          className="mt-4 rounded-xl border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-300"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <div className="mt-6 space-y-4">
        {comments.length === 0 ? (
          <p className="text-sm text-zinc-500">
            No comments yet. Be the first to comment.
          </p>
        ) : (
          comments.map((comment) => (
            <CommentCard
              key={`${comment.id}-${
                autoEditId === comment.id ? 'edit' : 'view'
              }`}
              comment={comment}
              canDelete={user?.id === comment.user.id}
              canEdit={user?.id === comment.user.id}
              canVote={!user || user.id !== comment.user.id}
              autoEdit={autoEditId === comment.id}
              deleting={deletingId === comment.id}
              myVote={myVotes[String(comment.id)] ?? null}
              voting={votingId === comment.id}
              reported={Boolean(reportedIds[comment.id])}
              reporting={reportingId === comment.id}
              onDelete={handleDelete}
              onVote={handleVote}
              onReport={handleReport}
              onEdit={handleEdit}
            />
          ))
        )}
      </div>

      {page < totalPages ? (
        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={handleLoadMore}
            disabled={loadingMore}
            className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:border-emerald-500 disabled:opacity-50"
          >
            {loadingMore ? 'Loading…' : 'Load more comments'}
          </button>
        </div>
      ) : null}

      <ConfirmModal
        open={pendingDeleteId !== null}
        title="Delete comment?"
        message="Delete this comment permanently?"
        confirmLabel="Delete"
        busy={deletingId !== null}
        onConfirm={() => {
          void confirmDelete();
        }}
        onCancel={() => setPendingDeleteId(null)}
      />
    </section>
  );
}
