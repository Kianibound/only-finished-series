export type ReportStatus = 'PENDING' | 'CONFIRMED' | 'DISMISSED';

export type ReportAutoVerdict = 'CONFIRMED' | 'INCONCLUSIVE';

export type CreateReportResponse =
  | { outcome: 'submitted' }
  | { outcome: 'already-reported' };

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
  status: ReportStatus;
  autoVerdict: ReportAutoVerdict;
  createdAt: Date;
  resolvedAt: Date | null;
  series: AdminReportSeries;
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
