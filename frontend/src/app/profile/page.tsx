'use client';

import Image from 'next/image';
import {
  imageUrl,
  preloadSeriesArtwork,
  seriesArtworkPreloadProps,
} from '@/lib/images';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { FormEvent } from 'react';
import { ApiError, apiFetch } from '@/lib/api-client';
import type { UserProfile } from '@/lib/api-client';
import { AuthBackground } from '@/components/auth-background';
import { AvatarPicker } from '@/components/avatar-picker';
import { AvatarUpdatedToast } from '@/components/avatar-updated-toast';
import { Toast } from '@/components/toast';
import { BackToHome } from '@/components/back-to-home';
import { BackToTop } from '@/components/back-to-top';
import { ChangePasswordForm } from '@/components/change-password-form';
import { ConfirmModal } from '@/components/confirm-modal';
import { ContributorBadges } from '@/components/contributor-badges';
import { DailyPickCard } from '@/components/daily-pick-card';
import { Filters } from '@/components/filters';
import { PuzzleGame } from '@/components/puzzle-game';
import { PuzzleStatsPanel } from '@/components/puzzle-stats-panel';
import { RecapsPanel } from '@/components/recaps-panel';
import { WatchChallengeCard } from '@/components/watch-challenge-card';
import { PENDING_SHARE_KEY } from '@/lib/puzzle-share';
import { SeriesLinkCard } from '@/components/series-link-card';
import { SiteHeader } from '@/components/site-header';
import { TrophyShelf } from '@/components/trophy-shelf';
import { ActivityHeatmap } from '@/components/activity-heatmap';
import { UserAvatar } from '@/components/user-avatar';
import { WatchedButton } from '@/components/watched-button';
import type { SeriesSummary } from '@/lib/series-api';
import { fetchGenres, type Genre } from '@/lib/series-api';
import { logout } from '@/lib/logout';
import { formatMembershipDuration } from '@/lib/membership';
import { refreshCurrentUser } from '@/lib/use-current-user';
import { useOptimisticSearchParams } from '@/lib/use-optimistic-search-params';
import {
  fetchWatchedSeries,
  fetchWatchedStats,
  type WatchedStatsResponse,
  type WatchedSeriesItem,
} from '@/lib/watched-api';
import { useWatchedState } from '@/lib/watched-state';
import { fetchWatchlist, removeFromWatchlist } from '@/lib/watchlist-api';
import type { WatchlistSort } from '@/lib/watchlist-api';
import { publishWatchlistChange } from '@/lib/watchlist-state';
import {
  deleteComment,
  fetchMyComments,
  type MyCommentItem,
} from '@/lib/comments-api';
import { buildSeriesSlugFromSeries } from '@/lib/series-slug';
import {
  Badge,
  Button,
  Card,
  Input,
  MutedText,
  PageTitle,
  SectionTitle,
  Skeleton,
  buttonClasses,
} from '@/components/ui';

const MY_COMMENTS_PAGE_LIMIT = 20;
const WATCHED_PAGE_LIMIT = 20;

const PROFILE_TABS = [
  'overview',
  'watchlist',
  'watched',
  'puzzle',
  'recaps',
  'comments',
  'settings',
] as const;

type ProfileTab = (typeof PROFILE_TABS)[number];

const TAB_LABELS: Record<ProfileTab, string> = {
  overview: 'Overview',
  watchlist: 'Watchlist',
  watched: 'Watched',
  puzzle: 'Puzzle',
  recaps: 'Recaps',
  comments: 'Comments',
  settings: 'Settings',
};

function isProfileTab(value: string | null): value is ProfileTab {
  return value !== null && (PROFILE_TABS as readonly string[]).includes(value);
}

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
  onEdit: (comment: MyCommentItem) => void;
}

function ProfileCommentCard({
  comment,
  deleting,
  onDelete,
  onEdit,
}: ProfileCommentCardProps) {
  const [expanded, setExpanded] = useState(false);
  const canExpand = comment.body.length > 140;

  return (
    <Card as="article">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {comment.isSpoiler ? <Badge tone="amber">Spoiler</Badge> : null}
          {comment.isHidden ? <Badge tone="red">Hidden</Badge> : null}
          <time dateTime={comment.createdAt} className="text-xs text-zinc-400">
            {formatCommentDate(comment.createdAt)}
          </time>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onEdit(comment)}
            className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-300"
          >
            Edit
          </button>
          <Button
            variant="danger"
            size="sm"
            type="button"
            onClick={() => onDelete(comment.id)}
            disabled={deleting}
          >
            {deleting ? 'Deleting…' : 'Delete'}
          </Button>
        </div>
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
        {...seriesArtworkPreloadProps(comment.series)}
        className={`${buttonClasses('ghost', 'xs', 'emerald')} mt-3 max-w-full`}
      >
        <span className="relative h-8 w-6 shrink-0 overflow-hidden rounded bg-zinc-800">
          {comment.series.posterPath ? (
            <Image
              decoding="async"
              src={imageUrl(comment.series.posterPath, 'thumb') ?? ''}
              unoptimized
              loading="lazy"
              alt=""
              fill
              sizes="24px"
              className="object-cover"
            />
          ) : null}
        </span>
        <span className="truncate">{comment.series.title}</span>
      </a>
    </Card>
  );
}

function ProfileLoading() {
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

function EmptyState({ title, message }: { title: string; message: string }) {
  return (
    <Card className="mt-4 text-sm text-zinc-400">
      <p className="font-medium text-zinc-200">{title}</p>
      <p className="mt-1">{message}</p>
      <Link
        href="/"
        className="mt-2 inline-block text-emerald-400 hover:text-emerald-300"
      >
        Browse finished series
      </Link>
    </Card>
  );
}

function ProfileContent() {
  const router = useRouter();
  // Tab + watchlist filters live in the URL (optimistically, see
  // useOptimisticSearchParams) so switching tabs, Back, and refresh
  // never reset the filters.
  const { params: searchParams, updateParams } = useOptimisticSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: ProfileTab = isProfileTab(rawTab) ? rawTab : 'overview';
  const [user, setUser] = useState<UserProfile | null>(null);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [watchlist, setWatchlist] = useState<SeriesSummary[]>([]);
  const [watchlistTotal, setWatchlistTotal] = useState(0);
  const [watchlistLoading, setWatchlistLoading] = useState(true);
  const [watchlistGenres, setWatchlistGenres] = useState<Genre[]>([]);
  const watchlistGenre = searchParams.get('genre') ?? '';
  const watchlistNetwork = searchParams.get('network') ?? '';
  const watchlistType = searchParams.get('type') ?? '';
  const watchlistYear = searchParams.get('year') ?? '';
  const watchlistMinRating = searchParams.get('minRating') ?? '';
  const watchlistSortParam = searchParams.get('sort');
  const watchlistFilters = useMemo(
    () => ({
      genre: watchlistGenre,
      network: watchlistNetwork,
      type: watchlistType,
      year: watchlistYear,
      minRating: watchlistMinRating,
      sort: (['popular', 'rating', 'rating-asc', 'newest', 'oldest'].includes(
        watchlistSortParam ?? '',
      )
        ? watchlistSortParam
        : 'popular') as WatchlistSort,
    }),
    [
      watchlistGenre,
      watchlistNetwork,
      watchlistType,
      watchlistYear,
      watchlistMinRating,
      watchlistSortParam,
    ],
  );
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [watchedSeries, setWatchedSeries] = useState<WatchedSeriesItem[]>([]);
  const [watchedSeriesTotal, setWatchedSeriesTotal] = useState(0);
  const [watchedPage, setWatchedPage] = useState(1);
  const [watchedTotalPages, setWatchedTotalPages] = useState(0);
  const [watchedSeriesLoading, setWatchedSeriesLoading] = useState(true);
  const [loadingMoreWatched, setLoadingMoreWatched] = useState(false);
  const watchedSentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreWatchedRef = useRef(false);
  const [myComments, setMyComments] = useState<MyCommentItem[]>([]);
  const [myCommentsTotal, setMyCommentsTotal] = useState(0);
  const [myCommentsPage, setMyCommentsPage] = useState(1);
  const [myCommentsTotalPages, setMyCommentsTotalPages] = useState(0);
  const [myCommentsLoading, setMyCommentsLoading] = useState(true);
  const [loadingMoreComments, setLoadingMoreComments] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<number | null>(
    null,
  );
  const [pendingDeleteCommentId, setPendingDeleteCommentId] = useState<
    number | null
  >(null);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [watchedStats, setWatchedStats] = useState<WatchedStatsResponse | null>(
    null,
  );
  const [watchedStatsError, setWatchedStatsError] = useState(false);
  const [puzzleStatsVersion, setPuzzleStatsVersion] = useState(0);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [avatarToastVisible, setAvatarToastVisible] = useState(false);
  const [commentDeletedToastVisible, setCommentDeletedToastVisible] =
    useState(false);
  const { total: watchedTotal, ids: watchedIds } = useWatchedState(
    user?.id ?? null,
  );
  const prevWatchedIdsRef = useRef<Set<number> | null>(null);

  // Unwatching from a watched-list card (or anywhere) removes the
  // card immediately, not only after the refetch below lands. The
  // ending vote is cleared through the shared store by
  // watched-state itself, so the detail page agrees at once.
  useEffect(() => {
    const prev = prevWatchedIdsRef.current;
    prevWatchedIdsRef.current = new Set(watchedIds);
    if (!prev || prev.size === 0) {
      return;
    }
    const removed = [...prev].filter((id) => !watchedIds.has(id));
    if (removed.length === 0) {
      return;
    }
    setWatchedSeries((current) =>
      current.filter((item) => !removed.includes(item.tmdbId)),
    );
    setWatchedSeriesTotal((current) => Math.max(0, current - removed.length));
  }, [watchedIds]);

  function selectTab(tab: ProfileTab): void {
    updateParams({ tab }, { push: true });
  }

  useEffect(() => {
    if (!user || activeTab === 'puzzle') {
      return;
    }

    try {
      if (window.sessionStorage.getItem(PENDING_SHARE_KEY)) {
        updateParams({ tab: 'puzzle' });
      }
    } catch {
      // Ignore storage failures.
    }
    // updateParams reads the optimistic query; tab/user are the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, user]);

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

  function handleAvatarSaved(updated: UserProfile) {
    setUser(updated);
    setName(updated.name ?? '');
    setAvatarPickerOpen(false);
    setAvatarToastVisible(true);
    refreshCurrentUser();
  }

  const dismissAvatarToast = useCallback(() => {
    setAvatarToastVisible(false);
  }, []);

  const dismissCommentDeletedToast = useCallback(() => {
    setCommentDeletedToastVisible(false);
  }, []);

  useEffect(() => {
    let cancelled = false;

    fetchGenres()
      .then((result) => {
        if (!cancelled) {
          setWatchlistGenres(result);
        }
      })
      .catch(() => {
        // Filters still render with the network and sort options.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;

    const timer = setTimeout(() => {
      setWatchlistLoading(true);

      fetchWatchlist({ page: 1, limit: 50, ...watchlistFilters })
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
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [user, watchlistFilters]);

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

    fetchWatchedSeries(1, WATCHED_PAGE_LIMIT)
      .then((result) => {
        if (!cancelled) {
          setWatchedSeries(result.items);
          setWatchedSeriesTotal(result.total);
          setWatchedPage(result.page);
          setWatchedTotalPages(result.totalPages);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWatchedSeries([]);
          setWatchedSeriesTotal(0);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setWatchedSeriesLoading(false);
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

  const loadMoreWatched = useCallback(async () => {
    if (
      loadingMoreWatchedRef.current ||
      watchedSeriesLoading ||
      watchedPage >= watchedTotalPages
    ) {
      return;
    }

    loadingMoreWatchedRef.current = true;
    setLoadingMoreWatched(true);

    try {
      const result = await fetchWatchedSeries(
        watchedPage + 1,
        WATCHED_PAGE_LIMIT,
      );
      setWatchedSeries((current) => {
        const byId = new Map(
          current.map((item) => [item.tmdbId, item] as const),
        );

        for (const item of result.items) {
          byId.set(item.tmdbId, item);
        }

        return [...byId.values()];
      });
      setWatchedPage(result.page);
      setWatchedTotalPages(result.totalPages);
      setWatchedSeriesTotal(result.total);
    } catch {
      setError('Could not load more watched series.');
    } finally {
      loadingMoreWatchedRef.current = false;
      setLoadingMoreWatched(false);
    }
  }, [watchedPage, watchedSeriesLoading, watchedTotalPages]);

  useEffect(() => {
    const sentinel = watchedSentinelRef.current;

    if (
      !sentinel ||
      watchedSeriesLoading ||
      loadingMoreWatched ||
      watchedSeries.length === 0 ||
      watchedPage >= watchedTotalPages
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMoreWatched();
        }
      },
      { rootMargin: '500px 0px' },
    );

    observer.observe(sentinel);

    return () => {
      observer.disconnect();
    };
  }, [
    loadMoreWatched,
    loadingMoreWatched,
    watchedPage,
    watchedSeries.length,
    watchedSeriesLoading,
    watchedTotalPages,
  ]);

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

  async function performDeleteComment(commentId: number) {
    setDeletingCommentId(commentId);
    setCommentsError(null);

    try {
      await deleteComment(commentId);
      setMyComments((current) =>
        current.filter((comment) => comment.id !== commentId),
      );
      setMyCommentsTotal((current) => Math.max(0, current - 1));
      setCommentDeletedToastVisible(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        setMyComments((current) =>
          current.filter((comment) => comment.id !== commentId),
        );
        setMyCommentsTotal((current) => Math.max(0, current - 1));
        setCommentDeletedToastVisible(true);
      } else {
        setCommentsError('Could not delete that comment.');
      }
    } finally {
      setDeletingCommentId(null);
      setPendingDeleteCommentId(null);
    }
  }

  function handleEditComment(comment: MyCommentItem) {
    const slug = buildSeriesSlugFromSeries(
      comment.series.originalTitle,
      comment.series.title,
      comment.series.tmdbId,
    );
    preloadSeriesArtwork(comment.series);
    router.push(`/series/${slug}?editComment=${comment.id}`);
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
      // Keep bookmark buttons everywhere in sync with the panel.
      if (user) {
        publishWatchlistChange(user.id, tmdbId, false);
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        setWatchlist((current) =>
          current.filter((item) => item.tmdbId !== tmdbId),
        );
        setWatchlistTotal((current) => Math.max(0, current - 1));
        if (user) {
          publishWatchlistChange(user.id, tmdbId, false);
        }
      } else {
        setError('Could not remove that series. Please try again.');
      }
    } finally {
      setRemovingId(null);
    }
  }

  if (loading) {
    return <ProfileLoading />;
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
        <section className="w-full max-w-4xl rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 shadow-xl sm:p-8">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setAvatarPickerOpen(true)}
                aria-label="Change avatar"
                className="group relative rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <UserAvatar
                  userId={user.id}
                  version={user.avatar?.version}
                  size="xl"
                  alt="Your avatar"
                />
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-zinc-900 bg-amber-500 text-zinc-950 transition group-hover:bg-amber-400"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-3.5 w-3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                  </svg>
                </span>
              </button>
              <div>
                <PageTitle>{user.name ?? 'Your profile'}</PageTitle>
                <MutedText className="mt-1">
                  Member for {formatMembershipDuration(user.createdAt)}
                </MutedText>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="ghost"
                size="md"
                hoverTone="emerald"
                type="button"
                onClick={() => selectTab('settings')}
              >
                Edit profile
              </Button>
              <Button
                variant="ghost"
                size="md"
                hoverTone="red"
                type="button"
                onClick={handleLogout}
              >
                Log out
              </Button>
              <BackToHome variant="inline" label="Back to home" />
            </div>
          </header>
          <Card
            padding="none"
            className="mt-6 flex flex-wrap gap-1.5 p-1.5"
            role="tablist"
            aria-label="Profile sections"
          >
            {PROFILE_TABS.map((tab) => {
              const count =
                tab === 'watchlist'
                  ? watchlistTotal
                  : tab === 'watched'
                    ? watchedTotal
                    : 0;

              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  id={`profile-tab-${tab}`}
                  aria-selected={activeTab === tab}
                  aria-controls={`profile-panel-${tab}`}
                  onClick={() => selectTab(tab)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    activeTab === tab
                      ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {TAB_LABELS[tab]}
                  {count > 0 ? (
                    <span className="rounded-full bg-zinc-900 px-1.5 text-[10px] font-semibold text-zinc-400">
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </Card>

          <div className="min-h-[700px]">
            {activeTab === 'overview' ? (
              <div
                id="profile-panel-overview"
                role="tabpanel"
                aria-labelledby="profile-tab-overview"
                className="mt-6 space-y-6"
              >
                <section
                  className="rounded-2xl border border-emerald-800/60 bg-gradient-to-br from-emerald-950/70 via-zinc-900 to-zinc-900 p-5"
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
                      <PageTitle
                        as="p"
                        className="mt-2 tracking-tight text-zinc-100 sm:text-3xl"
                      >
                        {watchedStats.watchedCount.toLocaleString('en-US')}{' '}
                        series
                        <span className="mx-2 text-zinc-600">·</span>
                        <span className="text-emerald-300">
                          ≈ {formatWatchedHours(watchedStats.totalMinutes)}{' '}
                          hours
                        </span>
                      </PageTitle>
                      <p className="mt-1 text-sm text-emerald-200/80">
                        ≈ {formatWatchedDays(watchedStats.totalMinutes)} days of
                        non-stop watching
                      </p>
                      <MutedText size="xs" className="mt-3">
                        Estimated from episode runtimes — series without runtime
                        data are excluded from hours.
                      </MutedText>
                    </>
                  ) : watchedStatsError ? (
                    <MutedText className="mt-2">
                      Your watch-time estimate is unavailable right now.
                    </MutedText>
                  ) : (
                    <MutedText className="mt-2">
                      Loading your watch time…
                    </MutedText>
                  )}
                </section>

                <WatchChallengeCard watchedTotal={watchedTotal} />

                <TrophyShelf />

                <ContributorBadges />

                <ActivityHeatmap />
              </div>
            ) : null}

            {activeTab === 'watchlist' ? (
              <div
                id="profile-panel-watchlist"
                role="tabpanel"
                aria-labelledby="profile-tab-watchlist"
                className="mt-6"
              >
                <DailyPickCard
                  watchlistTotal={watchlistTotal}
                  watchlistLoading={watchlistLoading}
                />

                <div className="mt-6">
                  <Filters
                    genre={watchlistFilters.genre}
                    network={watchlistFilters.network}
                    type={watchlistFilters.type}
                    year={watchlistFilters.year}
                    minRating={watchlistFilters.minRating}
                    sort={watchlistFilters.sort}
                    genres={watchlistGenres}
                    onGenreChange={(value) =>
                      updateParams({ genre: value || undefined })
                    }
                    onNetworkChange={(value) =>
                      updateParams({ network: value || undefined })
                    }
                    onTypeChange={(value) =>
                      updateParams({ type: value || undefined })
                    }
                    onYearChange={(value) =>
                      updateParams({ year: value || undefined })
                    }
                    onMinRatingChange={(value) =>
                      updateParams({ minRating: value || undefined })
                    }
                    onSortChange={(value) =>
                      updateParams({
                        sort: value === 'popular' ? undefined : value,
                      })
                    }
                    onReset={() =>
                      updateParams({
                        genre: undefined,
                        network: undefined,
                        type: undefined,
                        year: undefined,
                        minRating: undefined,
                        sort: undefined,
                      })
                    }
                  />
                </div>

                <div className="mt-6 flex items-baseline justify-between gap-3">
                  <SectionTitle>Your watchlist</SectionTitle>
                  <span className="text-xs text-zinc-400">
                    {watchlistTotal} saved
                  </span>
                </div>

                {watchlistLoading ? (
                  <div className="mt-4 grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {Array.from({ length: 20 }, (_, index) => (
                      <div
                        key={index}
                        className="flex h-full flex-col gap-2"
                        aria-hidden="true"
                      >
                        <Skeleton className="aspect-[2/3] rounded-xl border border-zinc-800 bg-zinc-900" />
                        <Skeleton className="h-8 rounded-lg bg-zinc-900" />
                      </div>
                    ))}
                  </div>
                ) : watchlist.length > 0 ? (
                  <div className="mt-4 grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {watchlist.map((item, itemIndex) => (
                      <div
                        key={item.tmdbId}
                        className="flex h-full flex-col gap-2"
                      >
                        <SeriesLinkCard series={item} eager={itemIndex < 3} />
                        <div className="mt-auto grid grid-cols-2 items-stretch gap-2">
                          <WatchedButton
                            tmdbId={item.tmdbId}
                            variant="chip"
                            fullWidth
                            showFlag={false}
                          />
                          <Button
                            variant="ghost"
                            size="sm"
                            hoverTone="red"
                            type="button"
                            onClick={() => handleRemove(item.tmdbId)}
                            disabled={removingId === item.tmdbId}
                            className="min-w-0 flex-1"
                          >
                            {removingId === item.tmdbId
                              ? 'Removing…'
                              : 'Remove'}
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    title="Your watchlist is empty."
                    message="Browse finished series and save something to watch later."
                  />
                )}
              </div>
            ) : null}

            {activeTab === 'watched' ? (
              <div
                id="profile-panel-watched"
                role="tabpanel"
                aria-labelledby="profile-tab-watched"
                className="mt-6"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <SectionTitle>Watched</SectionTitle>
                  <span className="text-xs text-zinc-400">
                    {watchedSeriesTotal} series
                  </span>
                </div>

                {watchedSeriesLoading ? (
                  <div
                    className="mt-4 grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3"
                    aria-hidden="true"
                  >
                    {Array.from({ length: 20 }, (_, index) => (
                      <Skeleton
                        key={index}
                        className="aspect-[2/3] rounded-xl border border-zinc-800 bg-zinc-900"
                      />
                    ))}
                  </div>
                ) : watchedSeries.length > 0 ? (
                  <>
                    <div className="mt-4 grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {watchedSeries.map((item, itemIndex) => (
                        <SeriesLinkCard
                          key={item.tmdbId}
                          series={item}
                          showBookmark={false}
                          eager={itemIndex < 3}
                        />
                      ))}
                    </div>

                    <div
                      ref={watchedSentinelRef}
                      aria-hidden="true"
                      className="h-1"
                    />

                    {loadingMoreWatched ? (
                      <MutedText className="mt-6 text-center">
                        Loading more watched series…
                      </MutedText>
                    ) : null}

                    {!loadingMoreWatched &&
                    watchedPage >= watchedTotalPages &&
                    watchedTotalPages > 0 ? (
                      <p className="mt-6 text-center text-sm text-zinc-400">
                        You have reached the end.
                      </p>
                    ) : null}
                  </>
                ) : (
                  <EmptyState
                    title="You haven't marked anything watched yet."
                    message="Use the check button on any poster to start your watched list."
                  />
                )}
              </div>
            ) : null}

            {activeTab === 'puzzle' ? (
              <div
                id="profile-panel-puzzle"
                role="tabpanel"
                aria-labelledby="profile-tab-puzzle"
                className="mt-6"
              >
                <PuzzleStatsPanel refreshKey={puzzleStatsVersion} />
                <div className="mt-6">
                  <PuzzleGame
                    onFinished={() =>
                      setPuzzleStatsVersion((version) => version + 1)
                    }
                  />
                </div>
              </div>
            ) : null}

            {activeTab === 'recaps' ? <RecapsPanel user={user} /> : null}

            {activeTab === 'settings' ? (
              <div
                id="profile-panel-settings"
                role="tabpanel"
                aria-labelledby="profile-tab-settings"
                className="mt-6 space-y-6"
              >
                <section aria-labelledby="profile-account-heading">
                  <SectionTitle id="profile-account-heading">
                    Account
                  </SectionTitle>
                  <dl className="mt-3 space-y-3 text-sm">
                    <div className="flex justify-between gap-4 border-b border-zinc-800 pb-3">
                      <dt className="text-zinc-400">Email</dt>
                      <dd className="truncate text-zinc-200">{user.email}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-zinc-400">Name</dt>
                      <dd className="text-zinc-200">
                        {user.name ?? 'No name'}
                      </dd>
                    </div>
                  </dl>

                  <form className="mt-4 space-y-3" onSubmit={handleUpdate}>
                    <label
                      className="block text-sm text-zinc-300"
                      htmlFor="name"
                    >
                      Change name
                    </label>
                    <Input
                      id="name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={50}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                    />
                    <Button
                      variant="primary"
                      size="lg"
                      type="submit"
                      disabled={saving}
                      className="w-full"
                    >
                      {saving ? 'Saving…' : 'Save name'}
                    </Button>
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
                </section>

                <ChangePasswordForm />
              </div>
            ) : null}

            {activeTab === 'comments' ? (
              <div
                id="profile-panel-comments"
                role="tabpanel"
                aria-labelledby="profile-tab-comments"
                className="mt-6"
              >
                <section aria-labelledby="profile-comments-heading">
                  <div className="flex items-baseline justify-between gap-3">
                    <SectionTitle id="profile-comments-heading">
                      My comments
                    </SectionTitle>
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
                    <div className="mt-4 space-y-3" aria-hidden="true">
                      {Array.from({ length: 10 }, (_, index) => (
                        <Skeleton
                          key={index}
                          className="h-24 rounded-xl border border-zinc-800 bg-zinc-900/50"
                        />
                      ))}
                    </div>
                  ) : myComments.length > 0 ? (
                    <div className="mt-4 space-y-3">
                      {myComments.map((comment) => (
                        <ProfileCommentCard
                          key={comment.id}
                          comment={comment}
                          deleting={deletingCommentId === comment.id}
                          onDelete={(commentId) =>
                            setPendingDeleteCommentId(commentId)
                          }
                          onEdit={handleEditComment}
                        />
                      ))}

                      {myCommentsPage < myCommentsTotalPages ? (
                        <Button
                          variant="ghost"
                          size="md"
                          hoverTone="emerald"
                          type="button"
                          onClick={() => void handleLoadMoreComments()}
                          disabled={loadingMoreComments}
                          className="w-full"
                        >
                          {loadingMoreComments
                            ? 'Loading…'
                            : 'Load more comments'}
                        </Button>
                      ) : null}
                    </div>
                  ) : (
                    <EmptyState
                      title="You haven't commented yet."
                      message="Open any series and join the conversation."
                    />
                  )}
                </section>
              </div>
            ) : null}
          </div>
        </section>
      </main>

      <ConfirmModal
        open={pendingDeleteCommentId !== null}
        title="Delete comment?"
        message="This permanently removes your comment and cannot be undone."
        confirmLabel="Delete comment"
        busy={deletingCommentId !== null}
        onConfirm={() => {
          if (pendingDeleteCommentId !== null) {
            void performDeleteComment(pendingDeleteCommentId);
          }
        }}
        onCancel={() => setPendingDeleteCommentId(null)}
      />

      <AvatarPicker
        open={avatarPickerOpen}
        user={user}
        onClose={() => setAvatarPickerOpen(false)}
        onSaved={handleAvatarSaved}
      />

      <AvatarUpdatedToast
        open={avatarToastVisible}
        onDismiss={dismissAvatarToast}
      />

      <Toast
        open={commentDeletedToastVisible}
        message="Comment deleted"
        onDismiss={dismissCommentDeletedToast}
      />

      <BackToTop />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<ProfileLoading />}>
      <ProfileContent />
    </Suspense>
  );
}
