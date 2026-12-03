import type { Metadata } from 'next';
import { BackToHome } from '@/components/back-to-home';
import { PuzzleGame } from '@/components/puzzle-game';
import { SiteHeader } from '@/components/site-header';
import { TmdbAttribution } from '@/components/tmdb-attribution';

export const metadata: Metadata = {
  title: 'Weekly puzzle',
  description:
    'Guess this week’s finished series from five clues — play free, no account needed.',
};

export default function PuzzlesPage() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <BackToHome variant="inline" label="Back to home" />
        <div className="mt-6">
          <PuzzleGame />
        </div>
      </main>
      <TmdbAttribution />
    </div>
  );
}
