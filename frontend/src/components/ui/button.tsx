import type { ButtonHTMLAttributes, Ref } from 'react';

export type ButtonVariant =
  | 'primary'
  | 'danger'
  | 'warning'
  | 'ghost'
  | 'subtle';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';
export type ButtonHoverTone = 'zinc' | 'emerald' | 'red' | 'amber';

const variantClasses: Record<ButtonVariant, string> = {
  primary: 'bg-emerald-600 text-white hover:bg-emerald-500',
  danger: 'bg-red-600 text-white hover:bg-red-500',
  warning: 'bg-amber-500 text-zinc-950 hover:bg-amber-400',
  ghost: 'border border-zinc-700 text-zinc-200',
  subtle: 'text-zinc-500',
};

const ghostHoverClasses: Record<ButtonHoverTone, string> = {
  zinc: 'hover:border-zinc-500',
  emerald: 'hover:border-emerald-500 hover:text-white',
  red: 'hover:border-red-500 hover:text-red-300',
  amber: 'hover:border-amber-500 hover:text-amber-300',
};

const subtleHoverClasses: Record<ButtonHoverTone, string> = {
  zinc: 'hover:text-white',
  emerald: 'hover:text-emerald-300',
  red: 'hover:text-red-300',
  amber: 'hover:text-amber-300',
};

const sizeClasses: Record<ButtonSize, string> = {
  xs: 'px-2 py-1 text-[11px] font-medium',
  sm: 'px-3 py-1.5 text-xs font-semibold',
  md: 'px-4 py-2 text-sm font-medium',
  lg: 'px-4 py-3 text-sm font-medium',
};

const baseClasses =
  'rounded-lg transition disabled:cursor-not-allowed disabled:opacity-60';

/**
 * The single definition of every button look in the app. Use it for <a> and
 * next/link elements that must look like a button; use <Button> for <button>.
 */
export function buttonClasses(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  hoverTone: ButtonHoverTone = 'zinc',
): string {
  const hover =
    variant === 'ghost'
      ? ghostHoverClasses[hoverTone]
      : variant === 'subtle'
        ? subtleHoverClasses[hoverTone]
        : '';
  return `${baseClasses} ${variantClasses[variant]}${hover ? ` ${hover}` : ''} ${sizeClasses[size]}`;
}

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Hover color for ghost/subtle buttons (border + text). Default 'zinc'. */
  hoverTone?: ButtonHoverTone;
  /** Disables the button while keeping its label (callers show their own busy text). */
  loading?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant = 'primary',
  size = 'md',
  hoverTone = 'zinc',
  loading = false,
  disabled,
  className,
  children,
  ref,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      ref={ref}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 ${buttonClasses(variant, size, hoverTone)}${className ? ` ${className}` : ''}`}
    >
      {children}
    </button>
  );
}
