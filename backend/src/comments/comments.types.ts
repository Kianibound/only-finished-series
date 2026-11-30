import type { CommentVoteValue } from '../generated/prisma/client';

export interface CommentAuthor {
  id: number;
  name: string | null;
}

export interface CommentItem {
  id: number;
  body: string;
  isSpoiler: boolean;
  createdAt: Date;
  user: CommentAuthor;
  likes: number;
  dislikes: number;
}

export interface PaginatedCommentsResponse {
  items: CommentItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CommentVoteResponse {
  likes: number;
  dislikes: number;
  myVote: CommentVoteValue | null;
}

export type MyCommentVotes = Record<number, CommentVoteValue>;
