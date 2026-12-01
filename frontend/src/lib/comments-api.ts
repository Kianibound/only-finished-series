import { apiFetch } from './api-client';
import type {
  CommentItem,
  PaginatedCommentsResponse,
} from './series-detail-data';

const PAGE_LIMIT = 20;

export type CommentVoteValue = 'LIKE' | 'DISLIKE';

export interface CommentVoteResponse {
  likes: number;
  dislikes: number;
  myVote: CommentVoteValue | null;
}

export interface MyCommentItem {
  id: number;
  body: string;
  isSpoiler: boolean;
  isHidden: boolean;
  createdAt: string;
  updatedAt: string;
  series: {
    tmdbId: number;
    title: string;
    originalTitle: string;
    posterPath: string | null;
  };
}

export interface PaginatedMyCommentsResponse {
  items: MyCommentItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export function fetchComments(
  tmdbId: number,
  page = 1,
): Promise<PaginatedCommentsResponse> {
  return apiFetch<PaginatedCommentsResponse>(
    `/series/${tmdbId}/comments?page=${page}&limit=${PAGE_LIMIT}`,
  );
}

export interface CreateCommentOptions {
  website?: string;
  turnstileToken?: string;
}

export function createComment(
  tmdbId: number,
  body: string,
  isSpoiler: boolean,
  options: CreateCommentOptions = {},
): Promise<CommentItem> {
  return apiFetch<CommentItem>(`/series/${tmdbId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body, isSpoiler, ...options }),
  });
}

export interface CommentReportResponse {
  reports: number;
  isHidden: boolean;
}

export function reportComment(
  commentId: number,
): Promise<CommentReportResponse> {
  return apiFetch<CommentReportResponse>(`/comments/${commentId}/report`, {
    method: 'POST',
  });
}

export function fetchMyComments(
  page = 1,
  limit = 20,
): Promise<PaginatedMyCommentsResponse> {
  return apiFetch<PaginatedMyCommentsResponse>(
    `/comments/mine?page=${page}&limit=${limit}`,
  );
}

export function updateComment(
  commentId: number,
  body: string,
  isSpoiler: boolean,
): Promise<CommentItem> {
  return apiFetch<CommentItem>(`/comments/${commentId}`, {
    method: 'PATCH',
    body: JSON.stringify({ body, isSpoiler }),
  });
}

export function deleteComment(commentId: number): Promise<{ success: true }> {
  return apiFetch<{ success: true }>(`/comments/${commentId}`, {
    method: 'DELETE',
  });
}

export function voteComment(
  commentId: number,
  value: CommentVoteValue,
): Promise<CommentVoteResponse> {
  return apiFetch<CommentVoteResponse>(`/comments/${commentId}/vote`, {
    method: 'POST',
    body: JSON.stringify({ value }),
  });
}

export function fetchMyVotes(
  tmdbId: number,
): Promise<Record<string, CommentVoteValue>> {
  return apiFetch<Record<string, CommentVoteValue>>(
    `/series/${tmdbId}/comments/my-votes`,
  );
}
