import Link from 'next/link';

export function BackToHome() {
  return (
    <Link
      href="/"
      className="fixed left-4 top-4 z-20 inline-flex items-center gap-2 rounded-lg border border-white/20 bg-zinc-950/80 px-3 py-2 text-sm font-medium text-zinc-100 shadow-lg backdrop-blur-sm transition hover:border-emerald-500 hover:text-white"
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
        <path d="M19 12H5M12 19l-7-7 7-7" />
      </svg>
      Back
    </Link>
  );
}
