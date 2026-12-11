import {
  BadGatewayException,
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
import { ImagesService } from './images.service';
import {
  isImagePreset,
  isValidImageFileName,
  negotiateFormat,
} from './images.types';

/**
 * Serves optimized TMDB images through our API (see ImagesService).
 *
 * @SkipThrottle: a single home-page view legitimately requests dozens
 * of images; counting them against the 300/min API limit would break
 * image loading for real users. Abuse is bounded instead by the preset
 * + file-name allowlists (only real TMDB image names, fixed variants,
 * disk-cached after first fetch).
 */
@SkipThrottle()
@Controller('images')
export class ImagesController {
  constructor(private readonly imagesService: ImagesService) {}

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

    // Helmet defaults Cross-Origin-Resource-Policy to same-origin,
    // which blocks the frontend (different origin) from embedding
    // these images. They are public TMDB artwork, so allow embedding.
    response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

    const format = negotiateFormat(accept);

    let image;
    try {
      image = await this.imagesService.getImage(preset, fileName, format);
    } catch {
      // Short negative cache so a flaky upstream is retried soon, but a
      // burst of requests for a missing image does not hammer it.
      response.setHeader('Cache-Control', 'public, max-age=60');
      throw new BadGatewayException('Image unavailable');
    }

    // TMDB paths are immutable (a new image means a new path), so the
    // optimized variant can be cached forever.
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    response.setHeader('ETag', image.etag);
    response.setHeader('Vary', 'Accept');

    if (ifNoneMatch === image.etag) {
      response.status(HttpStatus.NOT_MODIFIED).end();
      return;
    }

    response.setHeader('Content-Type', image.contentType);
    response.setHeader('Content-Length', String(image.body.length));
    response.status(HttpStatus.OK).end(image.body);
  }
}
