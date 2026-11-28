import Link from 'next/link';

export default function SeriesNotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 text-center">
        <p className="text-sm font-medium tracking-wide text-emerald-400">
          404
        </p>
        <h1 className="mt-2 text-2xl font-bold">Series not found</h1>
        <p className="mt-3 text-sm text-zinc-400">
          That series does not exist in the catalogue.
        </p>
        <Link
          href="/"
          className="mt-6 inline-block rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500"
        >
          Back to all series
        </Link>
      </section>
    </main>
  );
}
