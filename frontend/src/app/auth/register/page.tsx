'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiFetch } from '@/lib/api-client';
import { authErrorMessage } from '@/lib/errors';
import { OAuthButtons } from '@/components/oauth-buttons';
import { AuthBackground } from '@/components/auth-background';
import { BackToHome } from '@/components/back-to-home';
import { Logo } from '@/components/logo';
import { InlineStatus } from '@/components/inline-status';
import {
  Button,
  Input,
  Label,
  MutedText,
  PageTitle,
  PasswordInput,
} from '@/components/ui';

export default function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [registered, setRegistered] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await apiFetch<{ emailVerificationRequired: true }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password }),
      });
      setRegistered(true);
    } catch (error) {
      setError(authErrorMessage(error, 'register'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center px-6 py-12">
      <AuthBackground />
      <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 shadow-xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <BackToHome variant="inline" label="Back to home" />
          <Logo
            className="text-zinc-100"
            markClassName="h-8 w-8"
            wordmarkClassName="h-[24px]"
          />
        </div>
        <PageTitle>Create account</PageTitle>
        <MutedText className="mt-2">
          Create an account to save your comments and watchlist.
        </MutedText>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <div>
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              type="text"
              autoComplete="name"
              required
              minLength={2}
              maxLength={50}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="password">Password</Label>
            <PasswordInput
              id="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <MutedText size="xs" className="mt-1">
              At least 8 characters.
            </MutedText>
          </div>

          {error ? <InlineStatus kind="error">{error}</InlineStatus> : null}
          {registered ? (
            <InlineStatus kind="success">
              Account created. Please check your inbox and open the verification
              link, then log in. The link works once and expires in 24 hours.
            </InlineStatus>
          ) : (
            <Button
              variant="primary"
              size="lg"
              type="submit"
              disabled={loading}
              className="w-full"
            >
              {loading ? 'Creating account…' : 'Create account'}
            </Button>
          )}
        </form>

        <OAuthButtons />
        <MutedText className="mt-6 text-center">
          Already registered?{' '}
          <Link
            className="text-emerald-400 hover:text-emerald-300"
            href="/auth/login"
          >
            Log in
          </Link>
        </MutedText>
      </section>
    </main>
  );
}
