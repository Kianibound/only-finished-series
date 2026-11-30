import { apiFetch } from './api-client';
import type {
  CommentItem,
  PaginatedCommentsResponse,
} from './series-detail-data';

const PAGE_LIMIT = 20;

export function fetchComments(
  tmdbId: number,
  page = 1,
): Promise<PaginatedCommentsResponse> {
  return apiFetch<PaginatedCommentsResponse>(
    `/series/${tmdbId}/comments?page=${page}&limit=${PAGE_LIMIT}`,
  );
}

export function createComment(
  tmdbId: number,
  body: string,
  isSpoiler: boolean,
): Promise<CommentItem> {
  return apiFetch<CommentItem>(`/series/${tmdbId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body, isSpoiler }),
  });
}

export function deleteComment(commentId: number): Promise<{ success: true }> {
  return apiFetch<{ success: true }>(`/comments/${commentId}`, {
    method: 'DELETE',
  });
}
