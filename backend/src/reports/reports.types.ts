export type ReportStatus = 'PENDING' | 'CONFIRMED' | 'DISMISSED';

export type ReportAutoVerdict = 'CONFIRMED' | 'INCONCLUSIVE';

export const REPORT_REASONS = [
  'CANCELED_NOT_ENDED',
  'STATUS_TBD',
  'MORE_SEASONS_COMING',
  'NEW_EPISODES_AIRING',
  'OTHER',
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

type ReportSubmitted = { outcome: 'submitted' };
type ReportAlreadyReported = { outcome: 'already-reported' };

export type CreateReportResponse = ReportSubmitted | ReportAlreadyReported;

export interface MyReportResponse {
  reported: boolean;
}

export interface AdminReportSeries {
  tmdbId: number;
  title: string;
  originalTitle: string;
  posterPath: string | null;
  status: string;
  hidden: boolean;
}

export interface AdminReportItem {
  id: number;
  tmdbId: number;
  reason: ReportReason;
  /** Reporter email as submitted (normalized); always present, guest or not. */
  email: string;
  status: ReportStatus;
  autoVerdict: ReportAutoVerdict;
  createdAt: Date;
  resolvedAt: Date | null;
  series: AdminReportSeries;
  reporter: {
    /** Null for guest reports. */
    id: number | null;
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
