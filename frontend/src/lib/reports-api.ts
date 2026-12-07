import { apiFetch } from './api-client';

export type CreateReportResponse =
  { outcome: 'submitted' } | { outcome: 'already-reported' };

export interface MyReportResponse {
  reported: boolean;
}

export function createReport(tmdbId: number): Promise<CreateReportResponse> {
  return apiFetch<CreateReportResponse>('/reports', {
    method: 'POST',
    body: JSON.stringify({ tmdbId }),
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
  reporter: {
    id: number;
    name: string | null;
    email: string;
  };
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
