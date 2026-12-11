import { Module } from '@nestjs/common';
import { ImageWarmupService } from './image-warmup.service';
import { ImagesController } from './images.controller';
import { ImagesService } from './images.service';

@Module({
  controllers: [ImagesController],
  providers: [ImagesService, ImageWarmupService],
})
export class ImagesModule {}
