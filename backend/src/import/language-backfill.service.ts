import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import {
  runOriginBackfill,
  type OriginBackfillSummary,
} from './origin-backfill';
import { TmdbClient } from './tmdb.client';

export {
  clampOriginBackfillLimit,
  ORIGIN_BACKFILL_DEFAULT_LIMIT,
  ORIGIN_BACKFILL_MAX_LIMIT,
  type OriginBackfillSummary,
} from './origin-backfill';

/**
 * Fills originalLanguage for every series missing it (the detail
 * page shows it for all series, not only animation — the pre-2027
 * animation-only selection is why older non-animation rows stayed
 * "Unknown"). Bounded/resumable; see origin-backfill.ts.
 */
@Injectable()
export class LanguageBackfillService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tmdbClient: TmdbClient,
  ) {}

  backfill(limit?: number, afterId?: number): Promise<OriginBackfillSummary> {
    return runOriginBackfill({
      prisma: this.prisma,
      tmdbClient: this.tmdbClient,
      field: 'originalLanguage',
      label: 'Language',
      limit,
      afterId,
    });
  }
}
