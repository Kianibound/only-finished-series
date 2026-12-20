import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  HttpStatus,
  Param,
  Res,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ImagesService, type ServedImage } from './images.service';
import {
  isImagePreset,
  isValidImageFileName,
  isYouTubeThumbnailQuality,
  isYouTubeVideoId,
  negotiateFormat,
} from './images.types';

/**
 * Serves optimized TMDB and YouTube thumbnail images through our API
 * (see ImagesService).
 *
 * @SkipThrottle: a single home-page view legitimately requests dozens
 * of images; counting them against the 300/min API limit would break
 * image loading for real users. Abuse is bounded instead by the preset,
 * file-name, video-id, and quality allowlists, the upstream concurrency
 * cap, and the disk cache.
 */
@SkipThrottle()
@Controller('images')
export class ImagesController {
  constructor(private readonly imagesService: ImagesService) {}

  @Get('youtube/:videoId/:quality')
  async getYouTubeThumbnail(
    @Param('videoId') videoId: string,
    @Param('quality') quality: string,
    @Headers('accept') accept: string | undefined,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res() response: Response,
  ): Promise<void> {
    if (!isYouTubeVideoId(videoId) || !isYouTubeThumbnailQuality(quality)) {
      throw new BadRequestException('Invalid image request');
    }
    const image = await this.imagesService.getYouTubeThumbnail(
      videoId,
      quality,
      negotiateFormat(accept),
    );
    this.send(response, image, ifNoneMatch);
  }

  @Get(':preset/:fileName')
  async getImage(
    @Param('preset') preset: string,
    @Param('fileName') fileName: string,
    @Headers('accept') accept: string | undefined,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res() response: Response,
  ): Promise<void> {
    if (!isImagePreset(preset) || !isValidImageFileName(fileName)) {
      throw new BadRequestException('Invalid image request');
    }
    const image = await this.imagesService.getImage(
      preset,
      fileName,
      negotiateFormat(accept),
    );
    this.send(response, image, ifNoneMatch);
  }

  private send(
    response: Response,
    image: ServedImage,
    ifNoneMatch: string | undefined,
  ): void {
    // Helmet defaults Cross-Origin-Resource-Policy to same-origin,
    // which blocks the frontend (different origin) from embedding
    // these images. They are public artwork, so allow embedding.
    response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Access-Control-Expose-Headers', 'Server-Timing');
    response.setHeader('Server-Timing', image.serverTiming);

    if (image.unavailable) {
      // Never a fake 200: the frontend must see an error so its retry
      // logic runs and the real image replaces the skeleton once the
      // background fetch lands it in cache.
      response.setHeader('Retry-After', '2');
      response.setHeader('Cache-Control', 'no-store');
      response.status(HttpStatus.SERVICE_UNAVAILABLE).end();
      return;
    }

    response.setHeader('Cache-Control', image.cacheControl);
    response.setHeader('ETag', image.etag);

    if (ifNoneMatch === image.etag) {
      response.status(HttpStatus.NOT_MODIFIED).end();
      return;
    }

    response.setHeader('Content-Type', image.contentType);
    response.setHeader('Content-Length', String(image.body.length));
    response.status(HttpStatus.OK).end(image.body);
  }
}
