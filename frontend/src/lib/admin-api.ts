import { apiFetch } from './api-client';

export interface AdminCommentSeries {
  tmdbId: number;
  title: string;
  originalTitle: string;
  posterPath: string | null;
}

export interface AdminCommentItem {
  id: number;
  body: string;
  isSpoiler: boolean;
  isHidden: boolean;
  createdAt: string;
  user: { id: number; name: string | null };
  reports: number;
  series: AdminCommentSeries;
}

export interface AdminCommentsResponse {
  items: AdminCommentItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: { all: number; reported: number; hidden: number };
  seriesOptions: { tmdbId: number; title: string }[];
}

export type AdminCommentFilter = 'all' | 'reported' | 'hidden' | 'series';

export function fetchAdminComments(params: {
  filter?: AdminCommentFilter;
  series?: number;
  page?: number;
}): Promise<AdminCommentsResponse> {
  const query = new URLSearchParams();

  if (params.filter) {
    query.set('filter', params.filter);
  }

  if (params.series !== undefined) {
    query.set('series', String(params.series));
  }

  if (params.page) {
    query.set('page', String(params.page));
  }

  return apiFetch<AdminCommentsResponse>(`/admin/comments?${query.toString()}`);
}

export function setAdminCommentHidden(
  commentId: number,
  hidden: boolean,
): Promise<{ success: true; isHidden: boolean }> {
  return apiFetch<{ success: true; isHidden: boolean }>(
    `/admin/comments/${commentId}/${hidden ? 'hide' : 'unhide'}`,
    { method: 'POST' },
  );
}

/* ===== Admin Import modal ===== */

export type ImportJobKind =
  'weekly' | 'deeper' | 'resume' | 'good' | 'good-dry-run';
export type ImportJobStatus = 'running' | 'done' | 'stopped' | 'paused';
export type ImportPhase =
  'idle' | 'finding' | 'checking' | 'adding' | 'done' | 'stopped' | 'paused';
export type ImportJobStep = 'finding' | 'checking' | 'adding';

export interface ImportJobState {
  id: string;
  kind: ImportJobKind;
  status: ImportJobStatus;
  phase: ImportPhase;
  step: ImportJobStep;
  found: number;
  alreadyKnown: number;
  /** New candidates found (found minus already known). */
  newCandidates: number;
  checked: number;
  totalToCheck: number;
  /** Detail fetches settled so far (moves during early checking). */
  fetched: number;
  /** Candidates past the per-run cap, saved for later runs. */
  deferred: number;
  /** Pause requested; the job is stopping at the next safe point. */
  pauseRequested: boolean;
  added: number;
  review: number;
  failed: number;
  /** Failed this run and saved for a later Resume retry. */
  retryQueued: number;
  /** Gave up after repeated failures; later imports skip them. */
  retryDropped: number;
  remaining: number;
  /** Finale window covered by a deeper run, when known. */
  windowLabel?: string | null;
  stoppedReason: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface ImportCheckpointInfo {
  exists: boolean;
  remaining: number;
  context: string | null;
  updatedAt: string | null;
}

export interface ImportJobStatusResponse {
  job: ImportJobState | null;
  checkpoint: ImportCheckpointInfo;
}

export function fetchImportStatus(): Promise<ImportJobStatusResponse> {
  return apiFetch<ImportJobStatusResponse>('/admin/import/status');
}

export function startImportJob(
  kind: ImportJobKind,
): Promise<ImportJobStatusResponse> {
  return apiFetch<ImportJobStatusResponse>(`/admin/import/${kind}`, {
    method: 'POST',
  });
}

export function pauseImportJob(): Promise<ImportJobStatusResponse> {
  return apiFetch<ImportJobStatusResponse>('/admin/import/pause', {
    method: 'POST',
  });
}
