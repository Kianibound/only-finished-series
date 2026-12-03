import { Module } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WatchedController } from './watched.controller';
import { WatchedService } from './watched.service';

@Module({
  controllers: [WatchedController],
  providers: [WatchedService, JwtAuthGuard],
})
export class WatchedModule {}
