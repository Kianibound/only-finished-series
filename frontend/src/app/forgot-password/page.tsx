'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiFetch } from '@/lib/api-client';
import { inlineErrorMessage } from '@/lib/errors';
import { AuthPageShell } from '@/components/auth-page-shell';
import { InlineStatus } from '@/components/inline-status';
import { Button, Input, Label, MutedText } from '@/components/ui';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);
    setLoading(true);

    try {
      await apiFetch<{ success: true }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setStatus({
        kind: 'success',
        message:
          'If an account exists for this email, a password reset link is on its way. Please check your inbox.',
      });
    } catch (error) {
      setStatus({ kind: 'error', message: inlineErrorMessage(error) });
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthPageShell
      title="Forgot your password?"
      subtitle="Enter your account email and we will send you a reset link."
    >
      <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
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

        {status ? (
          <InlineStatus kind={status.kind}>{status.message}</InlineStatus>
        ) : null}

        <Button
          variant="primary"
          size="lg"
          type="submit"
          disabled={loading}
          className="w-full"
        >
          {loading ? 'Sending…' : 'Send reset link'}
        </Button>
      </form>

      <MutedText className="mt-6 text-center">
        Remembered it?{' '}
        <Link
          className="text-emerald-400 hover:text-emerald-300"
          href="/auth/login"
        >
          Log in
        </Link>
      </MutedText>
    </AuthPageShell>
  );
}
