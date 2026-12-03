export interface OAuthProfile {
  providerAccountId: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  photoUrl: string | null;
}

export interface OAuthProviderConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface OAuthProviderService {
  assertConfigured(): void;
  buildAuthorizationUrl(state: string): string;
  exchangeCode(code: string): Promise<OAuthProfile>;
}
