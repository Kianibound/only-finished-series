import { apiFetch } from './api-client';

export interface DuplicateSeries {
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
  | { outcome: 'duplicate'; series: DuplicateSeries };

export interface CreateSuggestionPayload {
  name: string;
  tmdbRef?: string;
  endYear?: string;
  email: string;
  website?: string;
  turnstileToken?: string;
}

export function createSuggestion(
  payload: CreateSuggestionPayload,
): Promise<CreateSuggestionResponse> {
  return apiFetch<CreateSuggestionResponse>('/suggestions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export type AdminSuggestionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type AdminSuggestionFilter = 'all' | 'pending' | 'approved' | 'rejected';

export interface AdminSuggestionItem {
  id: number;
  name: string;
  tmdbRef: string | null;
  endYear: number | null;
  status: AdminSuggestionStatus;
  resolvedTmdbId: number | null;
  createdAt: string;
  reviewedAt: string | null;
  importedAt: string | null;
}

export interface AdminSuggestionsResponse {
  items: AdminSuggestionItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: { pending: number; approved: number; rejected: number };
}

export function fetchAdminSuggestions(params: {
  status?: AdminSuggestionFilter;
  page?: number;
}): Promise<AdminSuggestionsResponse> {
  const query = new URLSearchParams();

  if (params.status) {
    query.set('status', params.status);
  }

  if (params.page) {
    query.set('page', String(params.page));
  }

  return apiFetch<AdminSuggestionsResponse>(
    `/admin/suggestions?${query.toString()}`,
  );
}

export function approveAdminSuggestion(
  id: number,
): Promise<{ success: true; tmdbId: number }> {
  return apiFetch<{ success: true; tmdbId: number }>(
    `/admin/suggestions/${id}/approve`,
    { method: 'POST' },
  );
}

export function rejectAdminSuggestion(id: number): Promise<{ success: true }> {
  return apiFetch<{ success: true }>(`/admin/suggestions/${id}/reject`, {
    method: 'POST',
  });
}
