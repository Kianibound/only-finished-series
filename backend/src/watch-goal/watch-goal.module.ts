import { Module } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WatchGoalController } from './watch-goal.controller';
import { WatchGoalService } from './watch-goal.service';

@Module({
  controllers: [WatchGoalController],
  providers: [WatchGoalService, JwtAuthGuard],
})
export class WatchGoalModule {}
