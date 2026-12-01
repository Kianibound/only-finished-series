import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const DEFAULT_BLOCKLIST = [
  'crypto',
  'bitcoin',
  'casino',
  'betting',
  'bet online',
  'earn money',
  'click here',
  'viagra',
  'porn',
  'xxx',
  'onlyfans',
  'escort',
];

const URL_PATTERN =
  /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|ru|xyz|top|info|biz|ly|me|tv)\b)/i;
const SHORTENER_PATTERN =
  /\b(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly)\b/i;
const REPEATED_CHARACTER = /(.)\1{7,}/;
const REPEATED_WORD = /\b(\w+)(?:\s+\1){3,}\b/i;

@Injectable()
export class SpamFilterService {
  constructor(private readonly configService: ConfigService) {}

  assertHuman(honeypot: string | undefined): void {
    if (honeypot?.trim()) {
      throw new BadRequestException('Your comment was rejected.');
    }
  }

  assertClean(body: string): void {
    if (URL_PATTERN.test(body) || SHORTENER_PATTERN.test(body)) {
      throw new BadRequestException('Links are not allowed in comments.');
    }

    const normalized = body.toLowerCase();

    for (const term of this.getBlocklist()) {
      if (normalized.includes(term)) {
        throw new BadRequestException(
          'This comment contains content that is not allowed.',
        );
      }
    }

    if (REPEATED_CHARACTER.test(body) || REPEATED_WORD.test(body)) {
      throw new BadRequestException(
        'This comment was blocked as spam. Please rephrase it.',
      );
    }
  }

  private getBlocklist(): string[] {
    const configured = (
      this.configService.get<string>('COMMENT_BLOCKLIST') ?? ''
    )
      .split(',')
      .map((term) => term.trim().toLowerCase())
      .filter(Boolean);

    return [...DEFAULT_BLOCKLIST, ...configured];
  }
}
