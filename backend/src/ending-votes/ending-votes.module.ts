import { Module } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { EndingVotesController } from './ending-votes.controller';
import { EndingVotesService } from './ending-votes.service';

@Module({
  controllers: [EndingVotesController],
  providers: [EndingVotesService, JwtAuthGuard],
})
export class EndingVotesModule {}
