import { AuthBackground } from '@/components/auth-background';
import { BackToHome } from '@/components/back-to-home';
import { Logo } from '@/components/logo';
import { MutedText, PageTitle } from '@/components/ui';

interface AuthPageShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

/** Shared card layout for the verify/forgot/reset password pages. */
export function AuthPageShell({
  title,
  subtitle,
  children,
}: AuthPageShellProps) {
  return (
    <main className="relative flex min-h-screen items-center justify-center px-6 py-12">
      <AuthBackground />
      <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 shadow-xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <BackToHome variant="inline" label="Back to home" />
          <Logo
            className="text-zinc-100"
            markClassName="h-8 w-8"
            wordmarkClassName="h-[24px]"
          />
        </div>
        <PageTitle>{title}</PageTitle>
        <MutedText className="mt-2">{subtitle}</MutedText>
        {children}
      </section>
    </main>
  );
}

export function AuthPageFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <section className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 text-center text-sm text-zinc-400 shadow-xl">
        Loading…
      </section>
    </main>
  );
}
