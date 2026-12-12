import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import type { AssessableSeries } from '../import/import.verification.service';
import { ImportVerificationService } from '../import/import.verification.service';
import { TmdbClient } from '../import/tmdb.client';
import type { CreateReportDto } from './dto/create-report.dto';
import type { ListAdminReportsQueryDto } from './dto/list-admin-reports-query.dto';
import type { MyReportQueryDto } from './dto/my-report-query.dto';
import { ReportRateLimiter } from './report-rate-limiter';
import type {
  AdminReportsResponse,
  CreateReportResponse,
  MyReportResponse,
  ReportStatus,
} from './reports.types';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;

/** TMDB statuses that mean the show is still running. */
const TMDB_RUNNING_STATUSES = new Set(['returning series', 'in production']);

const STATUS_MAP: Record<
  Exclude<NonNullable<ListAdminReportsQueryDto['status']>, 'all'>,
  ReportStatus
> = {
  pending: 'PENDING',
  confirmed: 'CONFIRMED',
  dismissed: 'DISMISSED',
};

const ADMIN_REPORT_SELECT = {
  id: true,
  tmdbId: true,
  reason: true,
  email: true,
  status: true,
  autoVerdict: true,
  createdAt: true,
  resolvedAt: true,
  series: {
    select: {
      tmdbId: true,
      title: true,
      originalTitle: true,
      posterPath: true,
      status: true,
      hidden: true,
    },
  },
  user: {
    select: {
      id: true,
      name: true,
      email: true,
    },
  },
} satisfies Prisma.SeriesReportSelect;

export interface ReportReporter {
  /** Null for guest reports. */
  userId: number | null;
  /** Account email for logged-in reporters; used when the DTO omits email. */
  accountEmail: string | null;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimiter: ReportRateLimiter,
    private readonly tmdbClient: TmdbClient,
    private readonly verificationService: ImportVerificationService,
  ) {}

  async create(
    reporter: ReportReporter,
    dto: CreateReportDto,
    ip?: string,
  ): Promise<CreateReportResponse> {
    const email = (dto.email ?? reporter.accountEmail)?.trim().toLowerCase();

    if (!email) {
      throw new BadRequestException(
        'Email is required to report a series. Please add your email so we can follow up.',
      );
    }

    this.rateLimiter.assertAllowed(
      reporter.userId !== null
        ? `user:${reporter.userId}`
        : `guest:${ip ?? email}`,
    );

    const series = await this.prisma.series.findUnique({
      where: { tmdbId: dto.tmdbId },
      select: { id: true, hidden: true },
    });

    if (!series) {
      throw new NotFoundException('Series not found.');
    }

    if (series.hidden) {
      throw new ConflictException('This series was already hidden.');
    }

    // One report per series per reporter: by account for logged-in users
    // (even if they type a different email) and by email for guests. The
    // (userId, tmdbId) and (email, tmdbId) unique indexes back this up.
    const existing = await this.prisma.seriesReport.findFirst({
      where: {
        tmdbId: dto.tmdbId,
        OR: [
          { email },
          ...(reporter.userId !== null ? [{ userId: reporter.userId }] : []),
        ],
      },
      select: { id: true },
    });

    if (existing) {
      return { outcome: 'already-reported' };
    }

    let report: { id: number };

    try {
      report = await this.prisma.seriesReport.create({
        data: {
          userId: reporter.userId,
          tmdbId: dto.tmdbId,
          reason: dto.reason,
          email,
        },
        select: { id: true },
      });
    } catch (error) {
      // A concurrent identical report won the race to the unique index.
      if (isUniqueConstraintError(error)) {
        return { outcome: 'already-reported' };
      }

      throw error;
    }

    // Auto-verification runs in the background: a slow or failing lookup
    // must never fail the report itself — it stays INCONCLUSIVE and waits
    // for admin review.
    void this.verifyReport(report.id, dto.tmdbId).catch((error) => {
      this.logger.error(
        `Auto-verification failed for report ${report.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });

    return { outcome: 'submitted' };
  }

  async myReport(
    userId: number,
    query: MyReportQueryDto,
  ): Promise<MyReportResponse> {
    const existing = await this.prisma.seriesReport.findUnique({
      where: { userId_tmdbId: { userId, tmdbId: query.tmdbId } },
      select: { id: true },
    });

    return { reported: existing !== null };
  }

  async listForAdmin(
    query: ListAdminReportsQueryDto,
  ): Promise<AdminReportsResponse> {
    const page = query.page ?? DEFAULT_PAGE;
    const limit = Math.min(query.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
    const status =
      query.status && query.status !== 'all'
        ? STATUS_MAP[query.status]
        : undefined;
    const where: Prisma.SeriesReportWhereInput = status ? { status } : {};

    const [items, total, pending, confirmed, dismissed] =
      await this.prisma.$transaction([
        this.prisma.seriesReport.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * limit,
          take: limit,
          select: ADMIN_REPORT_SELECT,
        }),
        this.prisma.seriesReport.count({ where }),
        this.prisma.seriesReport.count({ where: { status: 'PENDING' } }),
        this.prisma.seriesReport.count({ where: { status: 'CONFIRMED' } }),
        this.prisma.seriesReport.count({ where: { status: 'DISMISSED' } }),
      ]);

    return {
      items: items.map((item) => ({
        id: item.id,
        tmdbId: item.tmdbId,
        reason: item.reason,
        email: item.email,
        status: item.status,
        autoVerdict: item.autoVerdict,
        createdAt: item.createdAt,
        resolvedAt: item.resolvedAt,
        series: item.series,
        reporter: {
          id: item.user?.id ?? null,
          name: item.user?.name ?? null,
          email: item.email,
        },
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      counts: { pending, confirmed, dismissed },
    };
  }

  async hide(id: number): Promise<{ success: true }> {
    const report = await this.prisma.seriesReport.findUnique({
      where: { id },
      select: { id: true, tmdbId: true, status: true },
    });

    if (!report) {
      throw new NotFoundException('Report not found.');
    }

    if (report.status === 'DISMISSED') {
      throw new ConflictException('This report was already dismissed.');
    }

    if (report.status === 'CONFIRMED') {
      return { success: true };
    }

    await this.prisma.$transaction([
      this.prisma.series.update({
        where: { tmdbId: report.tmdbId },
        data: { hidden: true },
      }),
      this.prisma.seriesReport.update({
        where: { id },
        data: { status: 'CONFIRMED', resolvedAt: new Date() },
      }),
    ]);

    return { success: true };
  }

  async dismiss(id: number): Promise<{ success: true }> {
    const report = await this.prisma.seriesReport.findUnique({
      where: { id },
      select: { status: true },
    });

    if (!report) {
      throw new NotFoundException('Report not found.');
    }

    if (report.status === 'CONFIRMED') {
      throw new ConflictException(
        'This report was already confirmed and its series hidden.',
      );
    }

    if (report.status === 'DISMISSED') {
      return { success: true };
    }

    await this.prisma.seriesReport.update({
      where: { id },
      data: { status: 'DISMISSED', resolvedAt: new Date() },
    });

    return { success: true };
  }

  /**
   * Auto-verification: the show counts as confirmed-running only when 2+
   * sources agree it is running — the TMDB status itself ("Returning
   * Series" / "In Production") AND a TVmaze exact-ID lookup that also says
   * running. Anything else (TMDB still Ended, TVmaze says Ended, title-only
   * match, lookup failure) stays INCONCLUSIVE: sources can lag, so a report
   * is never auto-dismissed.
   */
  private async verifyReport(id: number, tmdbId: number): Promise<void> {
    const details = await this.tmdbClient.fetchSeriesDetailsWithCredits(tmdbId);

    const firstAirYear = details.first_air_date
      ? Number(details.first_air_date.slice(0, 4))
      : null;

    const assessable: AssessableSeries = {
      tmdbId: details.id,
      title: details.name,
      seasonCount: details.number_of_seasons,
      episodeCount: details.number_of_episodes,
      firstAirYear:
        firstAirYear !== null && Number.isSafeInteger(firstAirYear)
          ? firstAirYear
          : null,
      status: details.status,
      externalIds: {
        imdbId: details.external_ids?.imdb_id ?? null,
        tvdbId:
          details.external_ids?.tvdb_id != null
            ? String(details.external_ids.tvdb_id)
            : null,
      },
    };

    const { assessment } = await this.verificationService.assess(assessable);

    const tmdbRunning = TMDB_RUNNING_STATUSES.has(
      details.status.trim().toLowerCase(),
    );

    if (
      tmdbRunning &&
      assessment.endedVerdict === 'running' &&
      assessment.matchType === 'exact-id'
    ) {
      await this.prisma.seriesReport.update({
        where: { id },
        data: { autoVerdict: 'CONFIRMED' },
      });

      this.logger.log(
        `Report ${id} auto-verdict CONFIRMED: TMDB series ${tmdbId} is running (TMDB + TVmaze agree).`,
      );
      return;
    }

    this.logger.log(
      `Report ${id} left inconclusive: TMDB status "${details.status}", verification verdict ${assessment.endedVerdict} (${assessment.matchType}).`,
    );
  }
}
