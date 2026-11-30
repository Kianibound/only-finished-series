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
}

export interface PaginatedCommentsResponse {
  items: CommentItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
