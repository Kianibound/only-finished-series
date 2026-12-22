'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiFetch } from '@/lib/api-client';
import { inlineErrorMessage } from '@/lib/errors';
import { InlineStatus } from '@/components/inline-status';
import { Button, Input, MutedText, SectionTitle } from '@/components/ui';

/**
 * Change-password form for profile settings. The result is shown
 * inline under the form; other sessions are signed out by the
 * backend, this browser gets a fresh session cookie.
 */
export function ChangePasswordForm() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [status, setStatus] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);

    if (newPassword !== confirmPassword) {
      setStatus({ kind: 'error', message: 'Passwords do not match.' });
      return;
    }

    setSaving(true);

    try {
      await apiFetch<{ success: true }>('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setStatus({
        kind: 'success',
        message:
          'Password changed. Other sessions were signed out; this browser stays logged in.',
      });
    } catch (error) {
      setStatus({ kind: 'error', message: inlineErrorMessage(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="profile-password-heading">
      <SectionTitle id="profile-password-heading">Change password</SectionTitle>
      <MutedText className="mt-2">
        Accounts that sign in with Google or GitHub have no password to change.
      </MutedText>

      <form className="mt-4 space-y-3" onSubmit={handleSubmit}>
        <div>
          <label
            className="block text-sm text-zinc-300"
            htmlFor="current-password"
          >
            Current password
          </label>
          <Input
            id="current-password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={128}
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
        </div>

        <div>
          <label className="block text-sm text-zinc-300" htmlFor="new-password">
            New password
          </label>
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
          <MutedText size="xs" className="mt-1">
            At least 8 characters.
          </MutedText>
        </div>

        <div>
          <label
            className="block text-sm text-zinc-300"
            htmlFor="confirm-new-password"
          >
            Confirm new password
          </label>
          <Input
            id="confirm-new-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
        </div>

        {status ? (
          <InlineStatus kind={status.kind}>{status.message}</InlineStatus>
        ) : null}

        <Button
          variant="primary"
          size="lg"
          type="submit"
          disabled={saving}
          className="w-full"
        >
          {saving ? 'Changing…' : 'Change password'}
        </Button>
      </form>
    </section>
  );
}
