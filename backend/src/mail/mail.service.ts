import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface SendMailOptions {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

interface AppsScriptResponse {
  ok?: boolean;
  error?: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly appsScriptUrl: string;
  private readonly appsScriptSecret: string;

  constructor(private readonly configService: ConfigService) {
    this.appsScriptUrl = this.get('APPS_SCRIPT_URL');
    this.appsScriptSecret = this.get('APPS_SCRIPT_SECRET');

    if (!this.appsScriptUrl || !this.appsScriptSecret) {
      this.logger.warn(
        'Mail is not configured (APPS_SCRIPT_URL/APPS_SCRIPT_SECRET missing); outgoing mail will be skipped.',
      );
    }
  }

  isEnabled(): boolean {
    return Boolean(this.appsScriptUrl && this.appsScriptSecret);
  }

  async sendMail(options: SendMailOptions): Promise<void> {
    if (!this.isEnabled()) {
      this.logger.warn(
        `Mail is not configured; skipping email to ${options.to}.`,
      );
      return;
    }

    let response: Response;
    try {
      response = await fetch(this.appsScriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret: this.appsScriptSecret,
          to: options.to,
          subject: options.subject,
          text: options.text,
          fromName: 'Only Finished Series',
          ...(options.replyTo ? { replyTo: options.replyTo } : {}),
        }),
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      throw new Error(
        `Apps Script mail request failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        { cause: error },
      );
    }

    const body = (await response
      .json()
      .catch(() => null)) as AppsScriptResponse | null;

    if (!response.ok || body?.ok !== true) {
      const detail = body?.error ? `: ${body.error}` : '';
      throw new Error(
        `Apps Script mail request failed with status ${response.status}${detail}`,
      );
    }
  }

  private get(key: string): string {
    return this.configService.get<string>(key)?.trim() ?? '';
  }
}
