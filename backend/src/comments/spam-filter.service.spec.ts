import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { SpamFilterService } from './spam-filter.service';

const service = new SpamFilterService(new ConfigService({}));

describe('SpamFilterService', () => {
  it('accepts a normal comment', () => {
    expect(() =>
      service.assertClean('What a great ending to the show!'),
    ).not.toThrow();
  });

  it('rejects links and shortened links', () => {
    expect(() => service.assertClean('visit https://example.com now')).toThrow(
      BadRequestException,
    );
    expect(() => service.assertClean('details at bit.ly/abc123')).toThrow(
      BadRequestException,
    );
  });

  it('rejects blocklisted terms', () => {
    expect(() => service.assertClean('free crypto giveaway')).toThrow(
      BadRequestException,
    );
    expect(() => service.assertClean('CLICK HERE to win')).toThrow(
      BadRequestException,
    );
  });

  it('extends the blocklist from COMMENT_BLOCKLIST', () => {
    const configured = new SpamFilterService(
      new ConfigService({ COMMENT_BLOCKLIST: 'spoilerword, another-term' }),
    );

    expect(() => configured.assertClean('contains spoilerword here')).toThrow(
      BadRequestException,
    );
  });

  it('rejects heavy character or word repetition', () => {
    expect(() => service.assertClean('loooooooooool')).toThrow(
      BadRequestException,
    );
    expect(() => service.assertClean('spam spam spam spam spam')).toThrow(
      BadRequestException,
    );
  });

  it('rejects a filled honeypot', () => {
    expect(() => service.assertHuman('https://bot.example')).toThrow(
      BadRequestException,
    );
    expect(() => service.assertHuman('')).not.toThrow();
  });
});
