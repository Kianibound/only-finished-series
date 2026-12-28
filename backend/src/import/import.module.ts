import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '../database/database.module';
import { CreditsBackfillService } from './credits-backfill.service';
import { CreditsService } from './credits.service';
import { CountryBackfillService } from './country-backfill.service';
import { ImportReviewService } from './import-review.service';
import { ImportService } from './import.service';
import { ImportVerificationService } from './import.verification.service';
import { ImdbDatasetsService } from './imdb-datasets.service';
import { LanguageBackfillService } from './language-backfill.service';
import { NetworksReverifyService } from './networks-reverify.service';
import { OmdbClient } from './omdb.client';
import { ReverifyService } from './reverify.service';
import { ReviewSweepService } from './review-sweep.service';
import { RuntimeBackfillService } from './runtime-backfill.service';
import { TmdbClient } from './tmdb.client';
import { TrailerBackfillService } from './trailer-backfill.service';
import { WorthScoreBackfillService } from './worth-score-backfill.service';
import { TvmazeClient } from './tvmaze.client';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    DatabaseModule,
  ],
  providers: [
    TmdbClient,
    TvmazeClient,
    OmdbClient,
    CreditsService,
    CreditsBackfillService,
    CountryBackfillService,
    ImportReviewService,
    ImportVerificationService,
    ImportService,
    ImdbDatasetsService,
    LanguageBackfillService,
    NetworksReverifyService,
    ReverifyService,
    ReviewSweepService,
    RuntimeBackfillService,
    TrailerBackfillService,
    WorthScoreBackfillService,
  ],
  exports: [TmdbClient, ImportVerificationService, ImportService],
})
export class ImportModule {}
