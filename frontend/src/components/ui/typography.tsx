import type { HTMLAttributes } from 'react';

type TextElement = 'p' | 'span' | 'div' | 'h1' | 'h2' | 'h3' | 'section';

function textClassName(base: string, className?: string): string {
  return `${base}${className ? ` ${className}` : ''}`;
}

/** Page heading (h1 by default). */
export function PageTitle({
  as: Tag = 'h1',
  className,
  ...props
}: HTMLAttributes<HTMLElement> & { as?: TextElement }) {
  return (
    <Tag
      {...props}
      className={textClassName('text-2xl font-bold', className)}
    />
  );
}

/** Section heading (h2 by default). */
export function SectionTitle({
  as: Tag = 'h2',
  className,
  ...props
}: HTMLAttributes<HTMLElement> & { as?: TextElement }) {
  return (
    <Tag
      {...props}
      className={textClassName('text-lg font-semibold', className)}
    />
  );
}

/** Secondary/muted text. `size="xs"` is the tiny zinc-500 style. */
export function MutedText({
  as: Tag = 'p',
  size = 'sm',
  className,
  ...props
}: HTMLAttributes<HTMLElement> & {
  as?: TextElement;
  size?: 'sm' | 'xs';
}) {
  const base =
    size === 'xs' ? 'text-xs text-zinc-400' : 'text-sm text-zinc-400';
  return <Tag {...props} className={textClassName(base, className)} />;
}
