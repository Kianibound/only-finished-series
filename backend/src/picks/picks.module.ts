import { Module } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DailyPickController } from './daily-pick.controller';
import { DailyPickService } from './daily-pick.service';

@Module({
  controllers: [DailyPickController],
  providers: [DailyPickService, JwtAuthGuard],
})
export class PicksModule {}
