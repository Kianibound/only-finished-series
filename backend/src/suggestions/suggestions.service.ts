import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { SpamFilterService } from '../comments/spam-filter.service';
import { TurnstileService } from '../common/turnstile.service';
import { ImportService } from '../import/import.service';
import { ImportVerificationService } from '../import/import.verification.service';
import { mapTmdbSeries } from '../import/import.mapper';
import { TmdbClient } from '../import/tmdb.client';
import type { CreateSuggestionDto } from './dto/create-suggestion.dto';
import type { ListAdminSuggestionsQueryDto } from './dto/list-admin-suggestions-query.dto';
import { SuggestionRateLimiter } from './suggestion-rate-limiter';
import type {
  AdminSuggestionStatus,
  AdminSuggestionsResponse,
  CreateSuggestionResponse,
  SuggestionSeriesCard,
} from './suggestions.types';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;
const MAX_MATCH_CANDIDATES = 20;

const STATUS_MAP: Record<
  Exclude<NonNullable<ListAdminSuggestionsQueryDto['status']>, 'all'>,
  AdminSuggestionStatus
> = {
  pending: 'PENDING',
  approved: 'APPROVED',
  rejected: 'REJECTED',
};

const DUPLICATE_SELECT = {
  tmdbId: true,
  title: true,
  originalTitle: true,
  persianTitle: true,
  posterPath: true,
  lastAirYear: true,
  voteAverage: true,
  credits: {
    where: { role: 'DIRECTOR' },
    orderBy: { order: 'asc' },
    take: 1,
    select: { name: true },
  },
} satisfies Prisma.SeriesSelect;

const ADMIN_SUGGESTION_SELECT = {
  id: true,
  nameTitle: true,
  tmdbRef: true,
  endYear: true,
  status: true,
  resolvedTmdbId: true,
  createdAt: true,
  reviewedAt: true,
  importedAt: true,
} satisfies Prisma.SeriesSuggestionSelect;

type DuplicateCandidate = Prisma.SeriesGetPayload<{
  select: typeof DUPLICATE_SELECT;
}>;

export function normalizeSuggestionName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function toSuggestionTitleCase(normalized: string): string {
  return normalized
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function parseTmdbId(tmdbRef: string | undefined): number | null {
  if (!tmdbRef) {
    return null;
  }

  const match = /(\d{1,10})/.exec(tmdbRef);

  if (!match) {
    return null;
  }

  const id = Number(match[1]);

  return Number.isSafeInteger(id) && id > 0 && id <= 2_147_483_647 ? id : null;
}

@Injectable()
export class SuggestionsService {
  private readonly logger = new Logger(SuggestionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimiter: SuggestionRateLimiter,
    private readonly spamFilter: SpamFilterService,
    private readonly turnstile: TurnstileService,
    private readonly tmdbClient: TmdbClient,
    private readonly verificationService: ImportVerificationService,
    private readonly importService: ImportService,
  ) {}

  async create(
    dto: CreateSuggestionDto,
    ip: string | undefined,
  ): Promise<CreateSuggestionResponse> {
    this.spamFilter.assertHuman(dto.website);
    await this.turnstile.assertValid(dto.turnstileToken);
    this.rateLimiter.assertAllowed(ip);

    const nameNormalized = normalizeSuggestionName(dto.name);
    const nameTitle = toSuggestionTitleCase(nameNormalized);
    const tmdbId = parseTmdbId(dto.tmdbRef);
    const endYear = dto.endYear ? Number(dto.endYear) : null;

    const duplicate = await this.findLibraryDuplicate(nameNormalized, tmdbId);

    if (duplicate) {
      return { outcome: 'duplicate', series: duplicate };
    }

    const pending = await this.prisma.seriesSuggestion.findFirst({
      where: { nameNormalized, status: 'PENDING' },
      select: { id: true },
    });

    if (pending) {
      return { outcome: 'already-suggested' };
    }

    const suggestion = await this.prisma.seriesSuggestion.create({
      data: {
        nameNormalized,
        nameTitle,
        tmdbRef: dto.tmdbRef ?? null,
        endYear,
        email: dto.email,
        resolvedTmdbId: tmdbId,
        ip: ip ?? null,
      },
      select: { id: true },
    });

    if (tmdbId !== null) {
      void this.verifyAndMaybeImport(suggestion.id, tmdbId).catch((error) => {
        this.logger.error(
          `Verification failed for suggestion ${suggestion.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      });
    }

    return { outcome: 'submitted' };
  }

  async listForAdmin(
    query: ListAdminSuggestionsQueryDto,
  ): Promise<AdminSuggestionsResponse> {
    const page = query.page ?? DEFAULT_PAGE;
    const limit = Math.min(query.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
    const status =
      query.status && query.status !== 'all'
        ? STATUS_MAP[query.status]
        : undefined;
    const where: Prisma.SeriesSuggestionWhereInput = status ? { status } : {};

    const [items, total, pending, approved, rejected] =
      await this.prisma.$transaction([
        this.prisma.seriesSuggestion.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * limit,
          take: limit,
          select: ADMIN_SUGGESTION_SELECT,
        }),
        this.prisma.seriesSuggestion.count({ where }),
        this.prisma.seriesSuggestion.count({
          where: { status: 'PENDING' },
        }),
        this.prisma.seriesSuggestion.count({
          where: { status: 'APPROVED' },
        }),
        this.prisma.seriesSuggestion.count({
          where: { status: 'REJECTED' },
        }),
      ]);

    return {
      items: items.map((item) => ({
        id: item.id,
        name: item.nameTitle,
        tmdbRef: item.tmdbRef,
        endYear: item.endYear,
        status: item.status,
        resolvedTmdbId: item.resolvedTmdbId,
        createdAt: item.createdAt,
        reviewedAt: item.reviewedAt,
        importedAt: item.importedAt,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      counts: { pending, approved, rejected },
    };
  }

  async approve(id: number): Promise<{ success: true; tmdbId: number }> {
    const suggestion = await this.prisma.seriesSuggestion.findUnique({
      where: { id },
      select: {
        id: true,
        nameTitle: true,
        status: true,
        resolvedTmdbId: true,
      },
    });

    if (!suggestion) {
      throw new NotFoundException('Suggestion not found.');
    }

    if (suggestion.status === 'REJECTED') {
      throw new ConflictException('This suggestion was already rejected.');
    }

    if (suggestion.status === 'APPROVED' && suggestion.resolvedTmdbId) {
      return { success: true, tmdbId: suggestion.resolvedTmdbId };
    }

    let tmdbId = suggestion.resolvedTmdbId;

    if (!tmdbId) {
      tmdbId = await this.tmdbClient.searchSeriesByTitle(suggestion.nameTitle);
    }

    if (!tmdbId) {
      throw new ConflictException(
        'No TMDB match found. Reject this suggestion or ask for a TMDB link.',
      );
    }

    const summary = await this.importService.runForcedImport(tmdbId);

    if (summary.imported !== 1) {
      throw new ConflictException(
        'The import failed for this suggestion. It was left pending.',
      );
    }

    await this.prisma.seriesSuggestion.update({
      where: { id },
      data: {
        status: 'APPROVED',
        resolvedTmdbId: tmdbId,
        importedAt: new Date(),
        reviewedAt: new Date(),
      },
    });

    return { success: true, tmdbId };
  }

  async reject(id: number): Promise<{ success: true }> {
    const suggestion = await this.prisma.seriesSuggestion.findUnique({
      where: { id },
      select: { status: true },
    });

    if (!suggestion) {
      throw new NotFoundException('Suggestion not found.');
    }

    if (suggestion.status === 'APPROVED') {
      throw new ConflictException(
        'This suggestion was already imported and cannot be rejected.',
      );
    }

    await this.prisma.seriesSuggestion.update({
      where: { id },
      data: { status: 'REJECTED', reviewedAt: new Date() },
    });

    return { success: true };
  }

  private async findLibraryDuplicate(
    nameNormalized: string,
    tmdbId: number | null,
  ): Promise<SuggestionSeriesCard | null> {
    if (tmdbId !== null) {
      const byId = await this.prisma.series.findUnique({
        where: { tmdbId },
        select: DUPLICATE_SELECT,
      });

      if (byId) {
        return this.toCard(byId);
      }
    }

    const candidates = await this.prisma.series.findMany({
      where: {
        OR: [
          { title: { contains: nameNormalized, mode: 'insensitive' } },
          { originalTitle: { contains: nameNormalized, mode: 'insensitive' } },
          { persianTitle: { contains: nameNormalized, mode: 'insensitive' } },
        ],
      },
      take: MAX_MATCH_CANDIDATES,
      select: DUPLICATE_SELECT,
    });

    const match = candidates.find((candidate) =>
      [candidate.title, candidate.originalTitle, candidate.persianTitle].some(
        (title) =>
          typeof title === 'string' &&
          normalizeSuggestionName(title) === nameNormalized,
      ),
    );

    return match ? this.toCard(match) : null;
  }

  private toCard(series: DuplicateCandidate): SuggestionSeriesCard {
    return {
      tmdbId: series.tmdbId,
      title: series.title,
      originalTitle: series.originalTitle,
      posterPath: series.posterPath,
      lastAirYear: series.lastAirYear,
      voteAverage: series.voteAverage,
      director: series.credits[0]?.name ?? null,
    };
  }

  private async verifyAndMaybeImport(
    id: number,
    tmdbId: number,
  ): Promise<void> {
    const details = await this.tmdbClient.fetchSeriesDetailsWithCredits(tmdbId);
    const mapped = mapTmdbSeries(details);

    if (!mapped.ok) {
      this.logger.log(
        `Suggestion ${id} left for review: TMDB series ${tmdbId} skipped (${mapped.reason})`,
      );
      return;
    }

    const { assessment } = await this.verificationService.assess(mapped.data);

    if (assessment.endedVerdict !== 'confirmed-finished') {
      this.logger.log(
        `Suggestion ${id} left for review: verification returned ${assessment.endedVerdict} (${assessment.matchType})`,
      );
      return;
    }

    const result = await this.importService.importVerified(mapped.data);

    if (!result.imported) {
      return;
    }

    await this.prisma.seriesSuggestion.update({
      where: { id },
      data: {
        status: 'APPROVED',
        resolvedTmdbId: tmdbId,
        importedAt: new Date(),
        reviewedAt: new Date(),
      },
    });

    this.logger.log(
      `Suggestion ${id} auto-imported TMDB series ${tmdbId} (${assessment.sources.join(' + ')})`,
    );
  }
}
