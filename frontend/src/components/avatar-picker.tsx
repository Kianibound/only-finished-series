'use client';

import { useEffect, useId, useState } from 'react';
import { UserAvatar } from '@/components/user-avatar';
import { AVATAR_SERIES, STARTER_AVATARS } from '@/lib/avatar';
import { chooseAvatar, uploadAvatar } from '@/lib/avatar-api';
import type { UserProfile } from '@/lib/api-client';

type PickerTab = 'starter' | 'upload' | 'provider';

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

interface AvatarPickerProps {
  open: boolean;
  user: UserProfile;
  onClose: () => void;
  onSaved: (user: UserProfile) => void;
}

export function AvatarPicker({
  open,
  user,
  onClose,
  onSaved,
}: AvatarPickerProps) {
  const titleId = useId();
  const providerUrl = user.avatar?.providerUrl ?? null;
  const [tab, setTab] = useState<PickerTab>('starter');
  const [series, setSeries] = useState('all');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);

    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const needle = query.trim().toLowerCase();
  const filtered = STARTER_AVATARS.filter((avatar) => {
    const matchesSeries = series === 'all' || avatar.series === series;
    const matchesQuery =
      needle.length === 0 ||
      avatar.seriesLabel.toLowerCase().includes(needle) ||
      avatar.nameLabel.toLowerCase().includes(needle);

    return matchesSeries && matchesQuery;
  });

  async function saveStarter(fileName: string): Promise<void> {
    if (busy) {
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const updated = await chooseAvatar({
        source: 'starter',
        starter: fileName,
      });
      onSaved(updated);
    } catch {
      setError('Could not save that avatar. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function saveProvider(): Promise<void> {
    if (busy) {
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const updated = await chooseAvatar({ source: 'provider' });
      onSaved(updated);
    } catch {
      setError('Could not use your provider photo. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function handleFileChange(selected: File | null): void {
    setError(null);

    if (!selected) {
      setFile(null);
      setPreviewUrl(null);
      return;
    }

    if (!ACCEPTED_TYPES.includes(selected.type)) {
      setError('Choose a PNG, JPG or WebP image.');
      setFile(null);
      setPreviewUrl(null);
      return;
    }

    if (selected.size > MAX_AVATAR_BYTES) {
      setError('That image is too large. The limit is 2 MB.');
      setFile(null);
      setPreviewUrl(null);
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
  }

  async function saveUpload(): Promise<void> {
    if (!file || busy) {
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const updated = await uploadAvatar(file);
      onSaved(updated);
    } catch {
      setError('Could not upload that image. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-8 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-zinc-800 p-4 sm:p-5">
          <UserAvatar
            userId={user.id}
            version={user.avatar?.version}
            size="md"
            alt="Current avatar"
          />
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold text-zinc-100">
              Choose your avatar
            </h2>
            <p className="text-xs text-zinc-500">
              Series characters only — no real actor photos.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="ml-auto inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 border-b border-zinc-800 px-4 py-3 sm:px-5">
          {(
            [
              ['starter', 'Starter set'],
              ['upload', 'Upload'],
              ...(providerUrl ? [['provider', 'Provider photo'] as const] : []),
            ] as Array<readonly [PickerTab, string]>
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setTab(value);
                setError(null);
              }}
              aria-pressed={tab === value}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                tab === value
                  ? 'border-amber-400 bg-amber-500 text-zinc-950'
                  : 'border-zinc-700 text-zinc-300 hover:border-zinc-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {error ? (
            <p
              className="mb-3 rounded-lg bg-red-950/50 px-3 py-2 text-sm text-red-300"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          {tab === 'starter' ? (
            <div>
              <label className="sr-only" htmlFor="avatar-search">
                Search avatars
              </label>
              <input
                id="avatar-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search series or character…"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-500 focus:border-emerald-500"
              />

              <div className="mt-3 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSeries('all')}
                  aria-pressed={series === 'all'}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    series === 'all'
                      ? 'border-amber-400 bg-amber-500 text-zinc-950'
                      : 'border-zinc-700 text-zinc-300 hover:border-zinc-500'
                  }`}
                >
                  All series
                </button>
                {AVATAR_SERIES.map((option) => (
                  <button
                    key={option.slug}
                    type="button"
                    onClick={() => setSeries(option.slug)}
                    aria-pressed={series === option.slug}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      series === option.slug
                        ? 'border-amber-400 bg-amber-500 text-zinc-950'
                        : 'border-zinc-700 text-zinc-300 hover:border-zinc-500'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              {filtered.length > 0 ? (
                <div className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-5 sm:gap-3">
                  {filtered.map((avatar) => {
                    const selected =
                      user.avatar?.source === 'starter' &&
                      user.avatar.starter === avatar.file;

                    return (
                      <button
                        key={avatar.file}
                        type="button"
                        onClick={() => void saveStarter(avatar.file)}
                        disabled={busy}
                        aria-label={`Use ${avatar.nameLabel} from ${avatar.seriesLabel}`}
                        aria-pressed={selected}
                        className={`group flex flex-col items-center gap-1 rounded-xl border p-1.5 transition disabled:cursor-wait disabled:opacity-60 ${
                          selected
                            ? 'border-amber-400 bg-amber-500/10'
                            : 'border-zinc-800 hover:border-zinc-600'
                        }`}
                      >
                        {/* Avatars are local webp files under /avatars. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={avatar.src}
                          alt=""
                          loading="lazy"
                          className="aspect-square w-full rounded-lg object-cover"
                        />
                        <span className="w-full truncate text-center text-[10px] text-zinc-400">
                          {avatar.nameLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-4 text-sm text-zinc-500">
                  No avatars match that search.
                </p>
              )}
            </div>
          ) : null}

          {tab === 'upload' ? (
            <div className="space-y-4">
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-700 bg-zinc-950/60 px-4 py-8 text-center transition hover:border-emerald-500">
                <span className="text-sm font-medium text-zinc-200">
                  Choose an image
                </span>
                <span className="text-xs text-zinc-500">
                  PNG, JPG or WebP · up to 2 MB
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(event) =>
                    handleFileChange(event.target.files?.[0] ?? null)
                  }
                />
              </label>

              {previewUrl ? (
                <div className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt="Upload preview"
                    className="h-16 w-16 rounded-full border border-zinc-700 object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm text-zinc-200">
                      {file?.name}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleFileChange(null)}
                      className="mt-1 text-xs text-zinc-500 transition hover:text-red-300"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => void saveUpload()}
                disabled={!file || busy}
                className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? 'Uploading…' : 'Upload avatar'}
              </button>
            </div>
          ) : null}

          {tab === 'provider' && providerUrl ? (
            <div className="flex flex-col items-center gap-4 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={providerUrl}
                alt="Provider profile photo"
                className="h-24 w-24 rounded-full border border-zinc-700 object-cover"
              />
              <p className="max-w-sm text-sm text-zinc-400">
                Use the photo from your linked Google or GitHub account.
              </p>
              <button
                type="button"
                onClick={() => void saveProvider()}
                disabled={busy}
                className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? 'Saving…' : 'Use this photo'}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
