'use client';

import { useState } from 'react';
import { Card } from '@/components/ui';
import { ImportModal } from './import-modal';

/**
 * Import tab: a calm launcher. Everything else — choosing weekly /
 * deeper / resume / good finished series (7+) / its dry run,
 * confirming, live progress, summary — happens inside the wide
 * Import modal.
 */
export function ImportTab() {
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <div className="py-6">
      <Card padding="none" className="p-6 sm:p-8">
        <h2 className="text-lg font-extrabold tracking-tight text-zinc-100">
          Import finished series
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-400">
          Find series that recently ended or were canceled — or sweep every good
          finished series rated 7.0 or higher — check them against the other
          sources, and add the verified ones to the library. Series already in
          the library are always skipped, and anything unsure goes to the review
          list instead of being added.
        </p>

        <div className="mt-6 grid gap-2.5 text-sm sm:grid-cols-3">
          <div className="rounded-xl bg-emerald-900 px-4 py-3.5 text-emerald-100">
            <p className="font-extrabold">Weekly check</p>
            <p className="mt-1 text-xs font-semibold opacity-80">
              Finales from the last 14 days — the normal weekly run.
            </p>
          </div>
          <div className="rounded-xl bg-[#2e4d63] px-4 py-3.5 text-[#dceef8]">
            <p className="font-extrabold">Deeper search</p>
            <p className="mt-1 text-xs font-semibold opacity-80">
              One 180-day window per run, moving older each time — back to 1950.
            </p>
          </div>
          <div className="rounded-xl bg-[#453a63] px-4 py-3.5 text-[#e6defa]">
            <p className="font-extrabold">Resume</p>
            <p className="mt-1 text-xs font-semibold opacity-80">
              Continue a stopped import from its saved checkpoint.
            </p>
          </div>
          <div className="rounded-xl bg-[#5c4d26] px-4 py-3.5 text-[#f3e5bb] sm:col-span-2">
            <p className="font-extrabold">Good finished series (7+)</p>
            <p className="mt-1 text-xs font-semibold opacity-80">
              Every ended/canceled series rated 7.0 or higher on TMDB, however
              old — up to 300 new per run, the rest saved for Resume.
            </p>
          </div>
          <div className="rounded-xl bg-[#4a3f22] px-4 py-3.5 text-[#e9dcba]">
            <p className="font-extrabold">Dry run first</p>
            <p className="mt-1 text-xs font-semibold opacity-80">
              Preview the 7+ sweep — counts only, imports nothing.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="mt-6 inline-flex min-h-12 cursor-pointer items-center justify-center rounded-xl bg-[#3ecf8e] px-7 py-3.5 text-base font-extrabold text-[#06251a] shadow-[0_6px_22px_rgba(62,207,142,0.28)] transition-[background-color,transform] duration-200 ease-out hover:bg-[#5ee0a5] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950 active:scale-[0.98]"
        >
          Open import
        </button>
      </Card>

      <ImportModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </div>
  );
}
