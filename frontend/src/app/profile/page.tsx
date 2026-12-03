'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, apiFetch } from '@/lib/api-client';
import type { UserProfile } from '@/lib/api-client';
import { AuthBackground } from '@/components/auth-background';
import { BackToHome } from '@/components/back-to-home';
import { SeriesLinkCard } from '@/components/series-link-card';
import { SiteHeader } from '@/components/site-header';
import { WatchedButton } from '@/components/watched-button';
import type { SeriesSummary } from '@/lib/series-api';
import { logout } from '@/lib/logout';
import {
  fetchWatchedStats,
  type WatchedStatsResponse,
} from '@/lib/watched-api';
import { useWatchedState } from '@/lib/watched-state';
import { fetchWatchlist, removeFromWatchlist } from '@/lib/watchlist-api';
import {
  deleteComment,
  fetchMyComments,
  type MyCommentItem,
} from '@/lib/comments-api';
import { buildSeriesSlugFromSeries } from '@/lib/series-slug';

const MY_COMMENT_POSTER_BASE = 'https://image.tmdb.org/t/p/w92';
const MY_COMMENTS_PAGE_LIMIT = 20;

function formatCommentDate(value: string): string {
  return new Date(value).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  });
}

function formatWatchedHours(totalMinutes: number): string {
  return Math.round(totalMinutes / 60).toLocaleString('en-US');
}

function formatWatchedDays(totalMinutes: number): string {
  const days = totalMinutes / 60 / 24;

  return days.toLocaleString('en-US', {
    maximumFractionDigits: days < 100 ? 1 : 0,
  });
}

interface ProfileCommentCardProps {
  comment: MyCommentItem;
  deleting: boolean;
  onDelete: (commentId: number) => void;
}

function ProfileCommentCard({
  comment,
  deleting,
  onDelete,
}: ProfileCommentCardProps) {
  const [expanded, setExpanded] = useState(false);
  const canExpand = comment.body.length > 140;

  return (
    <article className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {comment.isSpoiler ? (
            <span className="rounded-full border border-amber-800 bg-amber-950/50 px-2 py-0.5 text-xs text-amber-300">
              Spoiler
            </span>
          ) : null}
          {comment.isHidden ? (
            <span className="rounded-full border border-red-800 bg-red-950/60 px-2 py-0.5 text-xs text-red-300">
              Hidden
            </span>
          ) : null}
          <time dateTime={comment.createdAt} className="text-xs text-zinc-500">
            {formatCommentDate(comment.createdAt)}
          </time>
        </div>
        <button
          type="button"
          onClick={() => onDelete(comment.id)}
          disabled={deleting}
          className="text-xs text-zinc-500 transition hover:text-red-300 disabled:opacity-50"
        >
          {deleting ? 'Deleting…' : 'Delete'}
        </button>
      </div>

      <p
        className={`mt-2 whitespace-pre-wrap text-sm text-zinc-300 ${
          expanded ? '' : 'line-clamp-2'
        }`}
      >
        {comment.body}
      </p>

      {canExpand ? (
        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          className="mt-1 text-xs text-emerald-400 transition hover:text-emerald-300"
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      ) : null}

      <a
        href={`/series/${buildSeriesSlugFromSeries(
          comment.series.originalTitle,
          comment.series.title,
          comment.series.tmdbId,
        )}`}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 inline-flex max-w-full items-center gap-2 rounded-lg border border-zinc-700 px-2 py-1 text-xs text-zinc-300 transition hover:border-emerald-500"
      >
        <span className="relative h-8 w-6 shrink-0 overflow-hidden rounded bg-zinc-800">
          {comment.series.posterPath ? (
            <Image
              src={`${MY_COMMENT_POSTER_BASE}${comment.series.posterPath}`}
              alt=""
              fill
              sizes="24px"
              className="object-cover"
            />
          ) : null}
        </span>
        <span className="truncate">{comment.series.title}</span>
      </a>
    </article>
  );
}

export default function ProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [watchlist, setWatchlist] = useState<SeriesSummary[]>([]);
  const [watchlistTotal, setWatchlistTotal] = useState(0);
  const [watchlistLoading, setWatchlistLoading] = useState(true);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [myComments, setMyComments] = useState<MyCommentItem[]>([]);
  const [myCommentsTotal, setMyCommentsTotal] = useState(0);
  const [myCommentsPage, setMyCommentsPage] = useState(1);
  const [myCommentsTotalPages, setMyCommentsTotalPages] = useState(0);
  const [myCommentsLoading, setMyCommentsLoading] = useState(true);
  const [loadingMoreComments, setLoadingMoreComments] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<number | null>(
    null,
  );
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [watchedStats, setWatchedStats] = useState<WatchedStatsResponse | null>(
    null,
  );
  const [watchedStatsError, setWatchedStatsError] = useState(false);
  const { total: watchedTotal } = useWatchedState(user?.id ?? null);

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
    await logout();
    router.push('/');
    router.refresh();
  }

  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;

    fetchWatchlist(1, 20)
      .then((result) => {
        if (!cancelled) {
          setWatchlist(result.items);
          setWatchlistTotal(result.total);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWatchlist([]);
          setWatchlistTotal(0);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setWatchlistLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;

    fetchWatchedStats()
      .then((stats) => {
        if (!cancelled) {
          setWatchedStats(stats);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWatchedStatsError(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user, watchedTotal]);

  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;

    fetchMyComments(1, MY_COMMENTS_PAGE_LIMIT)
      .then((result) => {
        if (!cancelled) {
          setMyComments(result.items);
          setMyCommentsTotal(result.total);
          setMyCommentsPage(result.page);
          setMyCommentsTotalPages(result.totalPages);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMyComments([]);
          setMyCommentsTotal(0);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setMyCommentsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  async function handleLoadMoreComments() {
    setLoadingMoreComments(true);
    setCommentsError(null);

    try {
      const result = await fetchMyComments(
        myCommentsPage + 1,
        MY_COMMENTS_PAGE_LIMIT,
      );
      setMyComments((current) => [...current, ...result.items]);
      setMyCommentsPage(result.page);
      setMyCommentsTotal(result.total);
      setMyCommentsTotalPages(result.totalPages);
    } catch {
      setCommentsError('Could not load more comments.');
    } finally {
      setLoadingMoreComments(false);
    }
  }

  async function handleDeleteComment(commentId: number) {
    if (!window.confirm('Delete this comment permanently?')) {
      return;
    }

    setDeletingCommentId(commentId);
    setCommentsError(null);

    try {
      await deleteComment(commentId);
      setMyComments((current) =>
        current.filter((comment) => comment.id !== commentId),
      );
      setMyCommentsTotal((current) => Math.max(0, current - 1));
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        setMyComments((current) =>
          current.filter((comment) => comment.id !== commentId),
        );
        setMyCommentsTotal((current) => Math.max(0, current - 1));
      } else {
        setCommentsError('Could not delete that comment.');
      }
    } finally {
      setDeletingCommentId(null);
    }
  }

  async function handleRemove(tmdbId: number) {
    setRemovingId(tmdbId);
    setError(null);

    try {
      await removeFromWatchlist(tmdbId);
      setWatchlist((current) =>
        current.filter((item) => item.tmdbId !== tmdbId),
      );
      setWatchlistTotal((current) => Math.max(0, current - 1));
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        setWatchlist((current) =>
          current.filter((item) => item.tmdbId !== tmdbId),
        );
        setWatchlistTotal((current) => Math.max(0, current - 1));
      } else {
        setError('Could not remove that series. Please try again.');
      }
    } finally {
      setRemovingId(null);
    }
  }

  if (loading) {
    return (
      <div className="relative flex min-h-screen flex-col">
        <SiteHeader />
        <main className="relative flex flex-1 items-center justify-center px-6">
          <AuthBackground />
          <p className="text-zinc-400">Loading…</p>
        </main>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="relative flex min-h-screen flex-col">
        <SiteHeader />
        <main className="relative flex flex-1 items-center justify-center px-6">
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
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen flex-col">
      <SiteHeader />
      <main className="relative flex flex-1 items-center justify-center px-6 py-12">
        <AuthBackground />
        <section className="w-full max-w-4xl rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 shadow-xl">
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

          <section
            className="mt-6 rounded-2xl border border-emerald-800/60 bg-gradient-to-br from-emerald-950/70 via-zinc-900 to-zinc-900 p-5"
            aria-labelledby="watched-stats-heading"
          >
            <h2
              id="watched-stats-heading"
              className="text-xs font-medium uppercase tracking-wide text-emerald-400"
            >
              Your watch time
            </h2>

            {watchedStats ? (
              <>
                <p className="mt-2 text-2xl font-bold tracking-tight text-zinc-100 sm:text-3xl">
                  {watchedStats.watchedCount.toLocaleString('en-US')} series
                  <span className="mx-2 text-zinc-600">·</span>
                  <span className="text-emerald-300">
                    ≈ {formatWatchedHours(watchedStats.totalMinutes)} hours
                  </span>
                </p>
                <p className="mt-1 text-sm text-emerald-200/80">
                  ≈ {formatWatchedDays(watchedStats.totalMinutes)} days of
                  non-stop watching
                </p>
                <p className="mt-3 text-xs text-zinc-500">
                  Estimated from episode runtimes — series without runtime data
                  are excluded from hours.
                </p>
              </>
            ) : watchedStatsError ? (
              <p className="mt-2 text-sm text-zinc-400">
                Your watch-time estimate is unavailable right now.
              </p>
            ) : (
              <p className="mt-2 text-sm text-zinc-400">
                Loading your watch time…
              </p>
            )}
          </section>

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

          <section
            className="mt-8 border-t border-zinc-800 pt-6"
            aria-labelledby="profile-watchlist-heading"
          >
            <div className="flex items-baseline justify-between gap-3">
              <h2
                id="profile-watchlist-heading"
                className="text-lg font-semibold"
              >
                Your watchlist
              </h2>
              <span className="text-xs text-zinc-400">
                {watchlistTotal} saved
              </span>
            </div>

            {watchlistLoading ? (
              <p className="mt-3 text-sm text-zinc-400">
                Loading your watchlist…
              </p>
            ) : watchlist.length > 0 ? (
              <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {watchlist.map((item) => (
                  <div key={item.tmdbId} className="space-y-2">
                    <SeriesLinkCard series={item} />
                    <div className="flex items-center gap-2">
                      <WatchedButton tmdbId={item.tmdbId} variant="chip" />
                      <button
                        type="button"
                        onClick={() => handleRemove(item.tmdbId)}
                        disabled={removingId === item.tmdbId}
                        className="min-w-0 flex-1 rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 transition hover:border-red-500 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {removingId === item.tmdbId ? 'Removing…' : 'Remove'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 text-sm text-zinc-400">
                <p>Your watchlist is empty.</p>
                <Link
                  href="/"
                  className="mt-2 inline-block text-emerald-400 hover:text-emerald-300"
                >
                  Browse finished series
                </Link>
              </div>
            )}
          </section>

          <section
            className="mt-8 border-t border-zinc-800 pt-6"
            aria-labelledby="profile-comments-heading"
          >
            <div className="flex items-baseline justify-between gap-3">
              <h2
                id="profile-comments-heading"
                className="text-lg font-semibold"
              >
                My comments
              </h2>
              <span className="text-xs text-zinc-400">
                {myCommentsTotal} total
              </span>
            </div>

            {commentsError ? (
              <p
                className="mt-3 rounded-lg bg-red-950/50 px-3 py-2 text-sm text-red-300"
                role="alert"
              >
                {commentsError}
              </p>
            ) : null}

            {myCommentsLoading ? (
              <p className="mt-3 text-sm text-zinc-400">
                Loading your comments…
              </p>
            ) : myComments.length > 0 ? (
              <div className="mt-4 space-y-3">
                {myComments.map((comment) => (
                  <ProfileCommentCard
                    key={comment.id}
                    comment={comment}
                    deleting={deletingCommentId === comment.id}
                    onDelete={handleDeleteComment}
                  />
                ))}

                {myCommentsPage < myCommentsTotalPages ? (
                  <button
                    type="button"
                    onClick={() => void handleLoadMoreComments()}
                    disabled={loadingMoreComments}
                    className="w-full rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 transition hover:border-emerald-500 disabled:opacity-50"
                  >
                    {loadingMoreComments ? 'Loading…' : 'Load more comments'}
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 text-sm text-zinc-400">
                <p>You haven&apos;t commented yet.</p>
                <Link
                  href="/"
                  className="mt-2 inline-block text-emerald-400 hover:text-emerald-300"
                >
                  Browse finished series
                </Link>
              </div>
            )}
          </section>

          <BackToHome variant="inline" label="Back to home" />
        </section>
      </main>
    </div>
  );
}
