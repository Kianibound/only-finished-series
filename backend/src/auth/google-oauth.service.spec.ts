import {
  BadGatewayException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GoogleOAuthService } from './google-oauth.service';

const configured = new ConfigService({
  GOOGLE_CLIENT_ID: 'google-client',
  GOOGLE_CLIENT_SECRET: 'google-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3001/auth/google/callback',
});

describe('GoogleOAuthService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds the authorization URL with the state and scopes', () => {
    const service = new GoogleOAuthService(configured);
    const url = new URL(
      service.buildAuthorizationUrl('state-123', 'challenge-abc'),
    );

    expect(url.origin + url.pathname).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth',
    );
    expect(url.searchParams.get('client_id')).toBe('google-client');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'http://localhost:3001/auth/google/callback',
    );
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    expect(url.searchParams.get('state')).toBe('state-123');
  });

  it('exchanges a code and maps the verified profile', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'google-token' }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sub: '123456',
            email: 'Reader@Example.com',
            email_verified: true,
            name: 'Reader',
            picture: 'https://google.example/photo.jpg',
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const service = new GoogleOAuthService(configured);
    const profile = await service.exchangeCode('code-123', 'verifier-xyz');

    expect(profile).toEqual({
      providerAccountId: '123456',
      email: 'reader@example.com',
      emailVerified: true,
      name: 'Reader',
      photoUrl: 'https://google.example/photo.jpg',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('rejects a failed token exchange', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('nope', { status: 400 })),
    );

    const service = new GoogleOAuthService(configured);

    await expect(
      service.exchangeCode('bad-code', 'verifier-xyz'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('maps provider network failures to 502', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('connect timeout')),
    );

    const service = new GoogleOAuthService(configured);

    await expect(
      service.exchangeCode('code', 'verifier-xyz'),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('throws 503 when the provider is not configured', () => {
    const service = new GoogleOAuthService(new ConfigService({}));

    expect(() => service.assertConfigured()).toThrow(
      ServiceUnavailableException,
    );
  });
});
