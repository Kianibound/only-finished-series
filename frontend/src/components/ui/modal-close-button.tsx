import type { Ref } from 'react';

export interface ModalCloseButtonProps {
  onClick: () => void;
  /** Accessible label. Default 'Close'. */
  label?: string;
  /** Positioning (e.g. `absolute right-3 top-3`) or layout (`ml-auto`). */
  className?: string;
  /** Size of the × glyph. Default `h-4 w-4`. */
  iconClassName?: string;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * The single × close button for modal dialogs (ticket 129).
 * 44px touch target (h-11 w-11) with the × glyph kept at h-4 w-4.
 * The button itself is unpositioned — positioning comes from `className`.
 */
export function ModalCloseButton({
  onClick,
  label = 'Close',
  className = '',
  iconClassName = 'h-4 w-4',
  ref,
}: ModalCloseButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-zinc-800 bg-white/[0.04] text-zinc-400 transition duration-200 ease-out hover:rotate-90 hover:border-emerald-300 hover:text-white hover:text-white${className ? ` ${className}` : ''}`}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className={iconClassName}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );
}
