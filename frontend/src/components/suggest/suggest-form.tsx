'use client';

import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '@/lib/api-client';
import { createSuggestion, type DuplicateSeries } from '@/lib/suggestions-api';
import { TurnstileWidget } from '@/components/admin/turnstile-widget';
import { SuggestDuplicateModal } from '@/components/suggest/suggest-duplicate-modal';
import { SuggestSuccessOverlay } from '@/components/suggest/suggest-success-overlay';

const inputClass =
  'w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-500';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SuggestForm() {
  const [name, setName] = useState('');
  const [tmdbRef, setTmdbRef] = useState('');
  const [endYear, setEndYear] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<DuplicateSeries | null>(null);
  const [alreadySuggested, setAlreadySuggested] = useState(false);
  const [success, setSuccess] = useState(false);

  const dismissSuccess = useCallback(() => setSuccess(false), []);
  const dismissDuplicate = useCallback(() => setDuplicate(null), []);

  function resetForm() {
    setName('');
    setTmdbRef('');
    setEndYear('');
    setEmail('');
    setWebsite('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setAlreadySuggested(false);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      setError('Please enter the series name.');
      return;
    }

    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (endYear.length > 0 && !/^\d{4}$/.test(endYear)) {
      setError('End year must be exactly 4 digits.');
      return;
    }

    setSubmitting(true);

    try {
      const result = await createSuggestion({
        name: trimmedName,
        tmdbRef: tmdbRef.trim() || undefined,
        endYear: endYear || undefined,
        email: trimmedEmail,
        website: website || undefined,
        turnstileToken: turnstileToken ?? undefined,
      });

      if (result.outcome === 'duplicate') {
        setDuplicate(result.series);
        return;
      }

      if (result.outcome === 'already-suggested') {
        setAlreadySuggested(true);
        return;
      }

      resetForm();
      setSuccess(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        setError(
          'You are suggesting too fast. Please wait a while before trying again.',
        );
      } else if (error instanceof ApiError) {
        setError(error.message);
      } else {
        setError('Could not submit your suggestion. Please try again.');
      }
    } finally {
      setSubmitting(false);
      setTurnstileResetKey((key) => key + 1);
    }
  }

  return (
    <>
      <form
        className="mt-6 space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6"
        onSubmit={handleSubmit}
      >
        <div>
          <label
            className="mb-1 block text-sm font-medium text-zinc-300"
            htmlFor="suggest-name"
          >
            Series name <span className="text-red-400">*</span>
          </label>
          <input
            id="suggest-name"
            type="text"
            required
            maxLength={200}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Breaking Bad"
            className={inputClass}
          />
        </div>

        <div>
          <label
            className="mb-1 block text-sm font-medium text-zinc-300"
            htmlFor="suggest-tmdb"
          >
            TMDB link or ID{' '}
            <span className="text-xs text-zinc-500">(optional)</span>
          </label>
          <input
            id="suggest-tmdb"
            type="text"
            inputMode="text"
            maxLength={500}
            value={tmdbRef}
            onChange={(event) => setTmdbRef(event.target.value)}
            placeholder="https://www.themoviedb.org/tv/1396 or 1396"
            className={inputClass}
          />
        </div>

        <div>
          <label
            className="mb-1 block text-sm font-medium text-zinc-300"
            htmlFor="suggest-end-year"
          >
            End year <span className="text-xs text-zinc-500">(optional)</span>
          </label>
          <input
            id="suggest-end-year"
            type="text"
            inputMode="numeric"
            pattern="[0-9]{4}"
            maxLength={4}
            value={endYear}
            onChange={(event) =>
              setEndYear(event.target.value.replace(/\D/g, '').slice(0, 4))
            }
            placeholder="e.g. 2013"
            className={inputClass}
          />
        </div>

        <div>
          <label
            className="mb-1 block text-sm font-medium text-zinc-300"
            htmlFor="suggest-email"
          >
            Email <span className="text-red-400">*</span>
          </label>
          <input
            id="suggest-email"
            type="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className={inputClass}
          />
          <p className="mt-1 text-xs text-zinc-500">
            Only used to let you know when the series is added. Never shown
            publicly.
          </p>
        </div>

        <div
          className="absolute -left-[9999px] top-auto h-0 w-0 overflow-hidden"
          aria-hidden="true"
        >
          <label>
            Website
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
            />
          </label>
        </div>

        <TurnstileWidget
          onToken={setTurnstileToken}
          resetKey={turnstileResetKey}
        />

        {error ? (
          <p
            className="rounded-xl border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-300"
            role="alert"
          >
            {error}
          </p>
        ) : null}

        {alreadySuggested ? (
          <p
            className="rounded-xl border border-amber-900/60 bg-amber-950/40 px-4 py-3 text-sm text-amber-200"
            role="status"
          >
            This series was already suggested and is still waiting for review.
          </p>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Submitting…' : 'Suggest series'}
        </button>
      </form>

      <SuggestDuplicateModal series={duplicate} onClose={dismissDuplicate} />
      <SuggestSuccessOverlay open={success} onDismiss={dismissSuccess} />
    </>
  );
}
