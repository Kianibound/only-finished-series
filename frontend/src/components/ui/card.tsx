import type { HTMLAttributes } from 'react';
export type CardTone = 'default' | 'danger' | 'warning' | 'success';
export type CardPadding = 'none' | 'sm' | 'md' | 'lg';
const toneClasses: Record<CardTone, string> = {
  default: 'border-zinc-800 bg-zinc-900/40',
  danger: 'border-red-900/60 bg-red-950/40',
  warning: 'border-amber-900/60 bg-amber-950/40',
  success: 'border-emerald-800/40 bg-emerald-950/15',
};
const paddingClasses: Record<CardPadding, string> = {
  none: '',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-5',
};
/**
 * The single definition of the standard panel. Use it for <div> panels; use
 * cardClasses() for <a>, next/link or <button> elements that must look like
 * a card.
 */
export function cardClasses(
  tone: CardTone = 'default',
  padding: CardPadding = 'md',
): string {
  return `rounded-xl border ${toneClasses[tone]} ${paddingClasses[padding]}`.trim();
}
export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  tone?: CardTone;
  padding?: CardPadding;
  /** Element to render — keeps the original semantics (e.g. <article>). */
  as?: 'div' | 'article' | 'section';
}
export function Card({
  tone = 'default',
  padding = 'md',
  as: Tag = 'div',
  className,
  ...props
}: CardProps) {
  return (
    <Tag
      {...props}
      className={`${cardClasses(tone, padding)}${className ? ` ${className}` : ''}`}
    />
  );
}
