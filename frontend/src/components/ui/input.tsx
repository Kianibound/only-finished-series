import type {
  HTMLAttributes,
  InputHTMLAttributes,
  LabelHTMLAttributes,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';

export type FieldSize = 'sm' | 'md';
export type FieldTone = 'emerald' | 'amber';

const fieldBase =
  'w-full rounded-lg border border-zinc-700 bg-zinc-950 text-zinc-100 outline-none disabled:opacity-50';

const fieldFocus: Record<FieldTone, string> = {
  emerald: 'focus:border-emerald-500',
  amber: 'focus:border-amber-500',
};

const fieldSizes: Record<FieldSize, string> = {
  sm: 'px-3 py-2 text-sm',
  md: 'px-4 py-3',
};

function fieldClasses(
  size: FieldSize,
  tone: FieldTone,
  className?: string,
): string {
  return `${fieldBase} ${fieldFocus[tone]} ${fieldSizes[size]}${className ? ` ${className}` : ''}`;
}

export interface InputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'size'
> {
  size?: FieldSize;
  tone?: FieldTone;
}

export function Input({
  size = 'md',
  tone = 'emerald',
  className,
  ...props
}: InputProps) {
  return <input {...props} className={fieldClasses(size, tone, className)} />;
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  size?: FieldSize;
  tone?: FieldTone;
}

export function Textarea({
  size = 'md',
  tone = 'emerald',
  className,
  ...props
}: TextareaProps) {
  return (
    <textarea {...props} className={fieldClasses(size, tone, className)} />
  );
}

export interface SelectProps extends Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'size'
> {
  size?: FieldSize;
  tone?: FieldTone;
}

export function Select({
  size = 'sm',
  tone = 'emerald',
  className,
  ...props
}: SelectProps) {
  return <select {...props} className={fieldClasses(size, tone, className)} />;
}

export interface LabelProps extends LabelHTMLAttributes<HTMLLabelElement> {
  size?: FieldSize;
}

export function Label({ size = 'md', className, ...props }: LabelProps) {
  const sizeClass =
    size === 'sm' ? 'text-xs text-zinc-400' : 'text-sm text-zinc-300';
  return (
    <label
      {...props}
      className={`mb-1 block ${sizeClass}${className ? ` ${className}` : ''}`}
    />
  );
}

export function FieldError({
  className,
  ...props
}: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      {...props}
      className={`mt-1 text-sm text-red-400${className ? ` ${className}` : ''}`}
    />
  );
}
