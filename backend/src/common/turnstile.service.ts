import { BadRequestException, HttpException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const SITEVERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const GENERIC_ERROR = 'Captcha verification failed. Please try again.';

@Injectable()
export class TurnstileService {
  constructor(private readonly configService: ConfigService) {}

  isEnabled(): boolean {
    return this.getSecret().length > 0;
  }

  async assertValid(token: string | undefined): Promise<void> {
    const secret = this.getSecret();

    if (!secret) {
      return;
    }

    const responseToken = token?.trim();

    if (!responseToken) {
      throw new BadRequestException(GENERIC_ERROR);
    }

    try {
      const response = await fetch(SITEVERIFY_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          secret,
          response: responseToken,
        }),
      });
      const data = (await response.json()) as { success?: boolean };

      if (!response.ok || data.success !== true) {
        throw new BadRequestException(GENERIC_ERROR);
      }
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new BadRequestException(GENERIC_ERROR);
    }
  }

  private getSecret(): string {
    return this.configService.get<string>('TURNSTILE_SECRET_KEY')?.trim() ?? '';
  }
}
