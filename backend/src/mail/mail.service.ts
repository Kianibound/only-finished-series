import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import type { Transporter } from 'nodemailer';

export interface SendMailOptions {
  to: string;
  subject: string;
  text: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;

  constructor(private readonly configService: ConfigService) {
    const host = this.get('SMTP_HOST');
    const user = this.get('SMTP_USER');
    const pass = this.get('SMTP_PASS');

    if (!host || !user || !pass) {
      this.logger.warn(
        'Mail is not configured (SMTP_HOST/SMTP_USER/SMTP_PASS missing); outgoing mail will be skipped.',
      );
      this.transporter = null;
      return;
    }

    this.transporter = createTransport({
      host,
      port: Number(this.get('SMTP_PORT') || 587),
      secure: false,
      auth: { user, pass },
    });
  }

  isEnabled(): boolean {
    return this.transporter !== null;
  }

  async sendMail(options: SendMailOptions): Promise<void> {
    if (!this.transporter) {
      this.logger.warn(
        `Mail is not configured; skipping email to ${options.to}.`,
      );
      return;
    }

    await this.transporter.sendMail({
      from: this.get('SMTP_USER'),
      to: options.to,
      subject: options.subject,
      text: options.text,
    });
  }

  private get(key: string): string {
    return this.configService.get<string>(key)?.trim() ?? '';
  }
}
