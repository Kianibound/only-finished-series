'use client';

import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';
import { apiFetch } from '@/lib/api-client';
import { inlineErrorMessage } from '@/lib/errors';
import { InlineStatus } from '@/components/inline-status';
import { Toast } from '@/components/toast';
import {
  Button,
  MutedText,
  PasswordInput,
  SectionTitle,
} from '@/components/ui';

/**
 * Change-password form for profile settings. Success shows a
 * bottom-of-page toast plus the inline result under the form;
 * errors stay inline. Other sessions are signed out by the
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
  const [toastVisible, setToastVisible] = useState(false);
  const dismissToast = useCallback(() => setToastVisible(false), []);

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
          'Password changed successfully. Other sessions were signed out; this browser stays logged in.',
      });
      setToastVisible(true);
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
          <PasswordInput
            id="current-password"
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
          <PasswordInput
            id="new-password"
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
          <PasswordInput
            id="confirm-new-password"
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

      <Toast
        open={toastVisible}
        message="Password changed successfully."
        onDismiss={dismissToast}
      />
    </section>
  );
}
