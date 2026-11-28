import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '../database/database.module';
import { ImportService } from './import.service';
import { TmdbClient } from './tmdb.client';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    DatabaseModule,
  ],
  providers: [TmdbClient, ImportService],
})
export class ImportModule {}
