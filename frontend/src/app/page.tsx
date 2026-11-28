import Link from 'next/link';

export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <section className="max-w-xl text-center">
        <p className="mb-3 text-sm font-medium tracking-wide text-emerald-400">
          Finished Series
        </p>
        <h1 className="text-4xl font-bold sm:text-5xl">
          فقط سریال‌های تمام‌شده
        </h1>
        <p className="mt-4 text-base text-zinc-400 sm:text-lg">
          اینجا خبری از «منتظر فصل بعدی» نیست. فقط سریال‌هایی که پایانشان مشخص
          است.
        </p>
        <div className="mt-8 flex items-center justify-center gap-4 text-sm">
          <Link
            className="rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white transition hover:bg-emerald-500"
            href="/auth/login"
          >
            ورود
          </Link>
          <Link
            className="rounded-lg border border-zinc-700 px-4 py-2 text-zinc-200 transition hover:border-emerald-500"
            href="/auth/register"
          >
            ثبت‌نام
          </Link>
          <Link
            className="text-zinc-400 transition hover:text-zinc-200"
            href="/profile"
          >
            پروفایل
          </Link>
        </div>
        <p className="mt-8 text-sm text-zinc-500">
          Placeholder home page — پروژه در حال ساخت است.
        </p>
      </section>
    </main>
  );
}
