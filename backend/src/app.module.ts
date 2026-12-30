import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER } from './auth/auth.constants';
import { AuthModule } from './auth/auth.module';
import { AuditLogModule } from './common/audit-log.module';
import { BadgesModule } from './badges/badges.module';
import { CommentsModule } from './comments/comments.module';
import { DatabaseModule } from './database/database.module';
import { EndingVotesModule } from './ending-votes/ending-votes.module';
import { HealthModule } from './health/health.module';
import { ImportAdminModule } from './import/import-admin.module';
import { ImagesModule } from './images/images.module';
import { PicksModule } from './picks/picks.module';
import { PuzzlesModule } from './puzzles/puzzles.module';
import { RecapsModule } from './recaps/recaps.module';
import { ReportsModule } from './reports/reports.module';
import { SeriesModule } from './series/series.module';
import { SuggestionsModule } from './suggestions/suggestions.module';
import { UsersModule } from './users/users.module';
import { VerdictsModule } from './verdicts/verdicts.module';
import { WatchedModule } from './watched/watched.module';
import { WatchGoalModule } from './watch-goal/watch-goal.module';
import { WatchlistModule } from './watchlist/watchlist.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('ACCESS_TOKEN_SECRET'),
        signOptions: {
          algorithm: JWT_ALGORITHM,
          issuer: JWT_ISSUER,
          audience: JWT_AUDIENCE,
          expiresIn: Number(
            configService.get<string>('ACCESS_TOKEN_TTL') ?? 900,
          ),
        },
        verifyOptions: {
          algorithms: [JWT_ALGORITHM],
          issuer: JWT_ISSUER,
          audience: JWT_AUDIENCE,
        },
      }),
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 300,
      },
    ]),
    DatabaseModule,
    AuditLogModule,
    BadgesModule,
    HealthModule,
    ImagesModule,
    SeriesModule,
    UsersModule,
    AuthModule,
    WatchlistModule,
    WatchedModule,
    WatchGoalModule,
    VerdictsModule,
    EndingVotesModule,
    CommentsModule,
    PuzzlesModule,
    PicksModule,
    RecapsModule,
    ReportsModule,
    SuggestionsModule,
    ImportAdminModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
