export interface SuggestionSeriesCard {
  tmdbId: number;
  title: string;
  originalTitle: string;
  posterPath: string | null;
  lastAirYear: number | null;
  voteAverage: number;
  director: string | null;
}

export type CreateSuggestionResponse =
  | { outcome: 'submitted' }
  | { outcome: 'already-suggested' }
  | { outcome: 'duplicate'; series: SuggestionSeriesCard };

export type AdminSuggestionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface AdminSuggestionItem {
  id: number;
  name: string;
  tmdbRef: string | null;
  endYear: number | null;
  status: AdminSuggestionStatus;
  resolvedTmdbId: number | null;
  createdAt: Date;
  reviewedAt: Date | null;
  importedAt: Date | null;
}

export interface AdminSuggestionsResponse {
  items: AdminSuggestionItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: { pending: number; approved: number; rejected: number };
}
