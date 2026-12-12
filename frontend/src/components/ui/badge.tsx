import type { HTMLAttributes } from 'react';

export type BadgeTone = 'default' | 'amber' | 'red' | 'emerald';
export type BadgeSize = 'sm' | 'md';

const toneClasses: Record<BadgeTone, string> = {
  default: 'border-zinc-700 bg-zinc-900 text-zinc-300',
  amber: 'border-amber-800 bg-amber-950/50 text-amber-300',
  red: 'border-red-800 bg-red-950/60 text-red-300',
  emerald: 'border-emerald-900 bg-emerald-950/40 text-emerald-300',
};

const sizeClasses: Record<BadgeSize, string> = {
  sm: 'px-2 py-0.5 text-xs',
  md: 'h-[30px] px-3.5 text-[12.5px] font-semibold',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  size?: BadgeSize;
}

export function Badge({
  tone = 'default',
  size = 'sm',
  className,
  ...props
}: BadgeProps) {
  return (
    <span
      {...props}
      className={`inline-flex items-center gap-1 rounded-full border ${toneClasses[tone]} ${sizeClasses[size]}${className ? ` ${className}` : ''}`}
    />
  );
}

/** The small amber uppercase eyebrow label used above section titles. */
export function Eyebrow({
  className,
  ...props
}: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      {...props}
      className={`text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-300${className ? ` ${className}` : ''}`}
    />
  );
}
