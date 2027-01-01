'use client';

export interface ChoiceChipOption<T extends string> {
  value: T;
  label: string;
}

interface ChoiceChipsProps<T extends string> {
  label: string;
  options: readonly ChoiceChipOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  disabled?: boolean;
  /**
   * wrap = chips flow and may wrap (default).
   * equal = one row of equal-width columns, never wraps — the
   * ending-vote questions use this so the third option never
   * drops under the first two, in the dropdown or the modal.
   */
  layout?: 'wrap' | 'equal';
}

/**
 * Shared single-choice chip row (ending vote, time planner).
 * C1a minimal-line look: transparent fill, mint-silver border;
 * the selected chip gets a mint border, a soft mint fill and a
 * check mark — clear at a glance, never overbright, no glow.
 */
export function ChoiceChips<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  layout = 'wrap',
}: ChoiceChipsProps<T>) {
  const equal = layout === 'equal';
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={equal ? 'grid w-full gap-1.5' : 'flex flex-wrap gap-1.5'}
      style={
        equal
          ? {
              gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
            }
          : undefined
      }
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={`inline-flex items-center gap-1 rounded-full border py-1.5 text-[13px] font-semibold transition duration-200 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:cursor-not-allowed disabled:opacity-45 ${
              equal
                ? 'min-h-11 justify-center px-2 text-center leading-tight'
                : 'min-h-9 px-3.5'
            } ${
              selected
                ? 'border-emerald-300 bg-emerald-300/[0.12] text-emerald-100 ring-1 ring-emerald-300/50'
                : 'border-zinc-700 bg-white/[0.04] text-zinc-300 hover:border-emerald-300/70 hover:text-white'
            }`}
          >
            {selected ? (
              <span aria-hidden="true" className="font-bold">
                ✓
              </span>
            ) : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
