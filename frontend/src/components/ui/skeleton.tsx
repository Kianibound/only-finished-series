import type { HTMLAttributes } from 'react';

/**
 * One loading shimmer. The shape and background stay on the call site (posters
 * are bg-zinc-900, bars are bg-zinc-800) — only the pulse itself is shared.
 */
export function Skeleton({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      {...props}
      className={`animate-pulse${className ? ` ${className}` : ''}`}
    />
  );
}
