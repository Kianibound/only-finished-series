import {
  BadGatewayException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GitHubOAuthService } from './github-oauth.service';

const configured = new ConfigService({
  GITHUB_CLIENT_ID: 'github-client',
  GITHUB_CLIENT_SECRET: 'github-secret',
  GITHUB_REDIRECT_URI: 'http://localhost:3001/auth/github/callback',
});

describe('GitHubOAuthService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds the authorization URL with the state and scopes', () => {
    const service = new GitHubOAuthService(configured);
    const url = new URL(
      service.buildAuthorizationUrl('state-456', 'challenge-abc'),
    );

    expect(url.origin + url.pathname).toBe(
      'https://github.com/login/oauth/authorize',
    );
    expect(url.searchParams.get('client_id')).toBe('github-client');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'http://localhost:3001/auth/github/callback',
    );
    expect(url.searchParams.get('scope')).toBe('read:user user:email');
    expect(url.searchParams.get('state')).toBe('state-456');
  });

  it('exchanges a code and picks the primary verified email', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'github-token' }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 42,
            login: 'reader',
            name: 'Reader',
            avatar_url: 'https://github.example/photo.png',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            { email: 'old@example.com', primary: false, verified: true },
            {
              email: 'Reader@Example.com',
              primary: true,
              verified: true,
            },
          ]),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const service = new GitHubOAuthService(configured);
    const profile = await service.exchangeCode('code-123', 'verifier-xyz');

    expect(profile).toEqual({
      providerAccountId: '42',
      email: 'reader@example.com',
      emailVerified: true,
      name: 'Reader',
      photoUrl: 'https://github.example/photo.png',
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('maps a missing verified email as unverified', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'github-token' }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 42, login: 'reader' }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([{ email: 'x@example.com', verified: false }]),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const service = new GitHubOAuthService(configured);

    await expect(
      service.exchangeCode('code-123', 'verifier-xyz'),
    ).resolves.toMatchObject({
      email: null,
      emailVerified: false,
    });
  });

  it('rejects a failed token exchange', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('nope', { status: 401 })),
    );

    const service = new GitHubOAuthService(configured);

    await expect(
      service.exchangeCode('bad-code', 'verifier-xyz'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('maps provider network failures to 502', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('connect timeout')),
    );

    const service = new GitHubOAuthService(configured);

    await expect(
      service.exchangeCode('code', 'verifier-xyz'),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('throws 503 when the provider is not configured', () => {
    const service = new GitHubOAuthService(new ConfigService({}));

    expect(() => service.assertConfigured()).toThrow(
      ServiceUnavailableException,
    );
  });
});
