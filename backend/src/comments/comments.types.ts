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
  updatedAt: Date;
  user: CommentAuthor;
  likes: number;
  dislikes: number;
}

export interface MyCommentItem {
  id: number;
  body: string;
  isSpoiler: boolean;
  isHidden: boolean;
  createdAt: Date;
  updatedAt: Date;
  series: AdminCommentSeries;
}

export interface PaginatedMyCommentsResponse {
  items: MyCommentItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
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

export interface ReportCommentResponse {
  reports: number;
  isHidden: boolean;
}

export interface AdminCommentSeries {
  tmdbId: number;
  title: string;
  originalTitle: string;
  posterPath: string | null;
}

export interface AdminSeriesOption {
  tmdbId: number;
  title: string;
}

export interface AdminCommentItem {
  id: number;
  body: string;
  isSpoiler: boolean;
  isHidden: boolean;
  createdAt: Date;
  user: CommentAuthor;
  reports: number;
  series: AdminCommentSeries;
}

export interface AdminCommentsResponse {
  items: AdminCommentItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: {
    all: number;
    reported: number;
    hidden: number;
  };
  seriesOptions: AdminSeriesOption[];
}
