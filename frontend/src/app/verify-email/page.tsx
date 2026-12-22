'use client';

import Link from 'next/link';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';
import { inlineErrorMessage } from '@/lib/errors';
import { AuthPageFallback, AuthPageShell } from '@/components/auth-page-shell';
import { InlineStatus } from '@/components/inline-status';
import { AuthBackground } from '@/components/auth-background';
import { MutedText, buttonClasses } from '@/components/ui';

type VerifyState =
  | { kind: 'working' }
  | { kind: 'success' }
  | { kind: 'error'; message: string };

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const [state, setState] = useState<VerifyState>(
    token
      ? { kind: 'working' }
      : {
          kind: 'error',
          message:
            'This verification link is missing its token. Please request a new one from the log in page.',
        },
  );
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) {
      return;
    }
    startedRef.current = true;

    // Keep the single-use token out of browser history and referrers.
    window.history.replaceState(null, '', '/verify-email');

    if (!token) {
      return;
    }

    apiFetch<{ success: true }>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    })
      .then(() => setState({ kind: 'success' }))
      .catch((error: unknown) =>
        setState({ kind: 'error', message: inlineErrorMessage(error) }),
      );
  }, [token]);

  if (state.kind === 'success') {
    return (
      <main className="relative flex min-h-screen items-center justify-center px-6 py-12">
        <AuthBackground />
        <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 text-center shadow-xl">
          <h1 className="text-4xl font-bold leading-tight text-emerald-300">
            Email verified successfully
          </h1>
          <Link
            href="/auth/login"
            className={`${buttonClasses('primary', 'lg')} mt-8 w-full`}
          >
            Back to login
          </Link>
        </section>
      </main>
    );
  }

  return (
    <AuthPageShell
      title="Verify your email"
      subtitle="Confirming your email address for Only Finished Series."
    >
      <div className="mt-6 space-y-4">
        {state.kind === 'working' ? (
          <MutedText>Verifying…</MutedText>
        ) : (
          <InlineStatus kind="error">{state.message}</InlineStatus>
        )}

        <MutedText className="text-center">
          <Link
            className="text-emerald-400 hover:text-emerald-300"
            href="/auth/login"
          >
            Go to log in
          </Link>
        </MutedText>
      </div>
    </AuthPageShell>
  );
}
export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<AuthPageFallback />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
