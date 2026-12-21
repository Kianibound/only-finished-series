import {
  BadRequestException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const SITEVERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const GENERIC_ERROR = 'Captcha verification failed. Please try again.';

/**
 * Fail closed in production: if the secret is forgotten at deploy
 * time, startup must fail loudly instead of silently disabling
 * CAPTCHA on admin login, suggestions, and comments. Local
 * development without a secret keeps working.
 */
export function assertTurnstileConfiguredForProduction(
  env: NodeJS.ProcessEnv = process.env,
): void {
  if (
    env.NODE_ENV === 'production' &&
    !(env.TURNSTILE_SECRET_KEY ?? '').trim()
  ) {
    throw new Error(
      'TURNSTILE_SECRET_KEY must be set in production (CAPTCHA would be silently disabled)',
    );
  }
}

@Injectable()
export class TurnstileService {
  constructor(private readonly configService: ConfigService) {}

  isEnabled(): boolean {
    return this.getSecret().length > 0;
  }

  async assertValid(token: string | undefined): Promise<void> {
    const secret = this.getSecret();

    if (!secret) {
      if (process.env.NODE_ENV === 'production') {
        throw new ServiceUnavailableException(GENERIC_ERROR);
      }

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
