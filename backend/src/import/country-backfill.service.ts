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
 * Fills originCountry for every series missing it. Bounded/
 * resumable; see origin-backfill.ts.
 */
@Injectable()
export class CountryBackfillService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tmdbClient: TmdbClient,
  ) {}

  backfill(limit?: number, afterId?: number): Promise<OriginBackfillSummary> {
    return runOriginBackfill({
      prisma: this.prisma,
      tmdbClient: this.tmdbClient,
      field: 'originCountry',
      label: 'Country',
      limit,
      afterId,
    });
  }
}
