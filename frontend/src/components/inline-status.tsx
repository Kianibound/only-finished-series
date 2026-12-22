interface InlineStatusProps {
  kind: 'success' | 'error';
  children: React.ReactNode;
}

/**
 * Result of a form action, shown inline under the form. Auth flows
 * use this instead of browser alerts or top/bottom notifications.
 */
export function InlineStatus({ kind, children }: InlineStatusProps) {
  return (
    <p
      className={
        kind === 'success'
          ? 'rounded-lg bg-emerald-950/50 px-3 py-2 text-sm text-emerald-300'
          : 'rounded-lg bg-red-950/50 px-3 py-2 text-sm text-red-300'
      }
      role={kind === 'error' ? 'alert' : 'status'}
    >
      {children}
    </p>
  );
}
