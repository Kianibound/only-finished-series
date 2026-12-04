import { Global, Module } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BadgesController } from './badges.controller';
import { BadgesService } from './badges.service';

@Global()
@Module({
  controllers: [BadgesController],
  providers: [BadgesService, JwtAuthGuard],
  exports: [BadgesService],
})
export class BadgesModule {}
