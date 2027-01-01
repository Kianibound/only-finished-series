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
}: ChoiceChipsProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex flex-wrap gap-1.5"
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
            className={`inline-flex min-h-9 items-center rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition duration-200 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:cursor-not-allowed disabled:opacity-45 ${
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
