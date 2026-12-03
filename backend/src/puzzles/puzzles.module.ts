import { Module } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from './guards/optional-jwt-auth.guard';
import { PuzzlesController } from './puzzles.controller';
import { PuzzlesService } from './puzzles.service';

@Module({
  controllers: [PuzzlesController],
  providers: [PuzzlesService, OptionalJwtAuthGuard, JwtAuthGuard],
  exports: [PuzzlesService],
})
export class PuzzlesModule {}
