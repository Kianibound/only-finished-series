import Link from 'next/link';
import { MutedText, PageTitle, buttonClasses } from '@/components/ui';

export default function SeriesNotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 text-center">
        <p className="text-sm font-medium tracking-wide text-emerald-400">
          404
        </p>
        <PageTitle className="mt-2">Series not found</PageTitle>
        <MutedText className="mt-3">
          That series does not exist in the catalogue.
        </MutedText>
        <Link
          href="/"
          className={`${buttonClasses('primary', 'md')} mt-6 inline-block`}
        >
          Back to all series
        </Link>
      </section>
    </main>
  );
}
