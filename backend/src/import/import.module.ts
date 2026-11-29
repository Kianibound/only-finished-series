import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '../database/database.module';
import { CreditsBackfillService } from './credits-backfill.service';
import { CreditsService } from './credits.service';
import { ImportReviewService } from './import-review.service';
import { ImportService } from './import.service';
import { ImportVerificationService } from './import.verification.service';
import { OmdbClient } from './omdb.client';
import { TmdbClient } from './tmdb.client';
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
    ImportReviewService,
    ImportVerificationService,
    ImportService,
  ],
})
export class ImportModule {}
