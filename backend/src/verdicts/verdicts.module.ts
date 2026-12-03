import { Module } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { VerdictsController } from './verdicts.controller';
import { VerdictsService } from './verdicts.service';

@Module({
  controllers: [VerdictsController],
  providers: [VerdictsService, JwtAuthGuard],
})
export class VerdictsModule {}
