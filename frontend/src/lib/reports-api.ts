import { apiFetch } from './api-client';

export type CreateReportResponse =
  { outcome: 'submitted' } | { outcome: 'already-reported' };

export interface MyReportResponse {
  reported: boolean;
}

export type ReportReason =
  | 'CANCELED_NOT_ENDED'
  | 'STATUS_TBD'
  | 'MORE_SEASONS_COMING'
  | 'NEW_EPISODES_AIRING'
  | 'OTHER';

export interface CreateReportInput {
  reason: ReportReason;
  email: string;
}

/**
 * Same endpoint as before (POST /reports); the payload now also carries
 * the chosen reason and the reporter's email. Guests may report too —
 * the email is how an admin can follow up.
 */
export function createReport(
  tmdbId: number,
  input: CreateReportInput,
): Promise<CreateReportResponse> {
  return apiFetch<CreateReportResponse>('/reports', {
    method: 'POST',
    body: JSON.stringify({ tmdbId, reason: input.reason, email: input.email }),
  });
}

export function fetchMyReport(tmdbId: number): Promise<MyReportResponse> {
  return apiFetch<MyReportResponse>(`/reports/mine?tmdbId=${tmdbId}`);
}

export type AdminReportStatus = 'PENDING' | 'CONFIRMED' | 'DISMISSED';
export type AdminReportFilter = 'all' | 'pending' | 'confirmed' | 'dismissed';
export type AdminReportAutoVerdict = 'CONFIRMED' | 'INCONCLUSIVE';

export interface AdminReportItem {
  id: number;
  tmdbId: number;
  status: AdminReportStatus;
  autoVerdict: AdminReportAutoVerdict;
  createdAt: string;
  resolvedAt: string | null;
  series: {
    tmdbId: number;
    title: string;
    originalTitle: string;
    posterPath: string | null;
    status: string;
    hidden: boolean;
  };
  /** Chosen reason + contact email (null on reports filed before the upgrade). */
  reason: ReportReason | string | null;
  email: string | null;
  /** Null for guest reports. */
  reporter: {
    id: number;
    name: string | null;
    email: string;
  } | null;
}

export interface AdminReportsResponse {
  items: AdminReportItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: { pending: number; confirmed: number; dismissed: number };
}

export function fetchAdminReports(params: {
  status?: AdminReportFilter;
  page?: number;
}): Promise<AdminReportsResponse> {
  const query = new URLSearchParams();

  if (params.status) {
    query.set('status', params.status);
  }

  if (params.page) {
    query.set('page', String(params.page));
  }

  return apiFetch<AdminReportsResponse>(`/admin/reports?${query.toString()}`);
}

export function hideAdminReport(id: number): Promise<{ success: true }> {
  return apiFetch<{ success: true }>(`/admin/reports/${id}/hide`, {
    method: 'POST',
  });
}

export function dismissAdminReport(id: number): Promise<{ success: true }> {
  return apiFetch<{ success: true }>(`/admin/reports/${id}/dismiss`, {
    method: 'POST',
  });
}
