import { Module } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RecapsController } from './recaps.controller';
import { RecapsService } from './recaps.service';

@Module({
  controllers: [RecapsController],
  providers: [RecapsService, JwtAuthGuard],
})
export class RecapsModule {}
