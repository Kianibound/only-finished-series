import type { ButtonHTMLAttributes, Ref } from 'react';

export type ButtonVariant =
  'primary' | 'danger' | 'warning' | 'ghost' | 'subtle';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';
export type ButtonHoverTone = 'zinc' | 'emerald' | 'red' | 'amber';

// C1a minimal-line system: transparent fills, mint-silver borders,
// border/text brighten on hover, underline-draw for ghost/subtle.
// No glow or shadow bloom on hover anywhere.
const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'border border-emerald-300 bg-transparent text-emerald-300 hover:border-[#eafff2] hover:bg-emerald-300/[0.07] hover:text-[#eafff2]',
  danger:
    'border border-red-400/50 bg-transparent text-red-300 hover:border-red-400/85 hover:bg-red-600/[0.14]',
  warning:
    'border border-amber-400/60 bg-transparent text-amber-400 hover:border-amber-400 hover:bg-amber-400/[0.08]',
  ghost: 'btn-underline relative border border-transparent text-zinc-300',
  subtle: 'btn-underline relative text-zinc-400',
};

const ghostHoverClasses: Record<ButtonHoverTone, string> = {
  zinc: 'hover:text-white',
  emerald: 'hover:text-emerald-300',
  red: 'hover:text-red-300',
  amber: 'hover:text-amber-300',
};

const subtleHoverClasses: Record<ButtonHoverTone, string> = {
  zinc: 'hover:text-white',
  emerald: 'hover:text-emerald-300',
  red: 'hover:text-red-300',
  amber: 'hover:text-amber-300',
};

const sizeClasses: Record<ButtonSize, string> = {
  xs: 'min-h-9 px-3 py-1.5 text-[11px] font-semibold',
  sm: 'min-h-11 px-4 py-2 text-xs font-semibold',
  md: 'min-h-11 px-5 py-2.5 text-sm font-semibold',
  lg: 'min-h-12 px-6 py-3 text-[15px] font-semibold',
};

const baseClasses =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-full text-center leading-tight transition-[transform,border-color,color,background-color] duration-200 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45';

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

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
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
