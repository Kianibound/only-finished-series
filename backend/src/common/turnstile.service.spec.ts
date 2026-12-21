import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assertTurnstileConfiguredForProduction,
  TurnstileService,
} from './turnstile.service';

const enabled = new TurnstileService(
  new ConfigService({ TURNSTILE_SECRET_KEY: 'secret-key' }),
);
const disabled = new TurnstileService(new ConfigService({}));

describe('TurnstileService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('bypasses verification when no secret is configured', async () => {
    await expect(disabled.assertValid(undefined)).resolves.toBeUndefined();
    expect(disabled.isEnabled()).toBe(false);
  });

  it('fails startup in production when the secret is missing', () => {
    expect(() =>
      assertTurnstileConfiguredForProduction({
        NODE_ENV: 'production',
      } as NodeJS.ProcessEnv),
    ).toThrow(/TURNSTILE_SECRET_KEY/);
    expect(() =>
      assertTurnstileConfiguredForProduction({
        NODE_ENV: 'production',
        TURNSTILE_SECRET_KEY: 'secret-key',
      } as NodeJS.ProcessEnv),
    ).not.toThrow();
    expect(() =>
      assertTurnstileConfiguredForProduction({
        NODE_ENV: 'development',
      } as NodeJS.ProcessEnv),
    ).not.toThrow();
  });

  it('requires a token when enabled', async () => {
    await expect(enabled.assertValid(undefined)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('accepts a token verified by Cloudflare', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ success: true }), {
          status: 200,
        }),
      ),
    );

    await expect(enabled.assertValid('token')).resolves.toBeUndefined();
  });

  it('rejects a token Cloudflare marks invalid', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ success: false }), {
          status: 200,
        }),
      ),
    );

    await expect(enabled.assertValid('token')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects when the verification request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('network down')),
    );

    await expect(enabled.assertValid('token')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
