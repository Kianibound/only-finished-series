'use client';

import { useEffect, useId, useRef, useState } from 'react';

export interface DropdownOption {
  value: string;
  label: string;
}

export interface DropdownProps {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  /** Accessible name for the trigger button, e.g. "Genre". */
  label: string;
  className?: string;
}

/**
 * One shared dropdown (listbox) for filter selects (ticket 132).
 * A native <select> popup is positioned by the browser and can run past the
 * viewport's right edge; this panel is rendered in the DOM inside the
 * trigger's relative wrapper, so it can never leave the viewport.
 * Keyboard: ArrowDown/ArrowUp move, Enter/Space pick, Escape closes,
 * Home/End jump. Focus stays on the trigger; the active option is exposed
 * through aria-activedescendant.
 */
export function Dropdown({
  value,
  options,
  onChange,
  label,
  className,
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();
  const selectedIndex = options.findIndex((option) => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    function handlePointerDown(event: MouseEvent) {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setActiveIndex(-1);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (open && activeIndex >= 0) {
      optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [open, activeIndex]);

  function openList() {
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
    setOpen(true);
  }

  function closeList() {
    setOpen(false);
    setActiveIndex(-1);
  }

  function pick(index: number) {
    const option = options[index];
    if (!option) {
      return;
    }
    closeList();
    if (option.value !== value) {
      onChange(option.value);
    }
  }

  return (
    <div
      ref={wrapperRef}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) {
          closeList();
        }
      }}
      className={`relative ${open ? 'z-50' : ''}${className ? ` ${className}` : ''}`}
    >
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={
          open && activeIndex >= 0
            ? `${listboxId}-option-${activeIndex}`
            : undefined
        }
        aria-label={label}
        onClick={() => (open ? closeList() : openList())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!open) {
              openList();
              return;
            }
            setActiveIndex((current) => {
              const next =
                event.key === 'ArrowDown' ? current + 1 : current - 1;
              return Math.max(0, Math.min(next, options.length - 1));
            });
          } else if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            if (!open) {
              openList();
            } else if (activeIndex >= 0) {
              pick(activeIndex);
            }
          } else if (event.key === 'Escape') {
            if (open) {
              event.preventDefault();
              closeList();
            }
          } else if (event.key === 'Home') {
            if (open) {
              event.preventDefault();
              setActiveIndex(0);
            }
          } else if (event.key === 'End') {
            if (open) {
              event.preventDefault();
              setActiveIndex(options.length - 1);
            }
          }
        }}
        className={`flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border bg-white/[0.06] px-3 py-2 text-left text-sm text-zinc-100 outline-none transition focus:border-emerald-400 ${open ? 'border-emerald-400/60 shadow-[0_0_0_3px_rgba(135,169,149,0.18)]' : 'border-white/10 hover:border-white/25'}`}
      >
        <span className="min-w-0 flex-1 truncate">
          {selected ? selected.label : ''}
        </span>
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-300 ${open ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={label}
          className="dd-menu thin-scroll absolute left-0 right-0 top-full z-50 mt-2 max-h-80 overflow-auto rounded-2xl border border-emerald-300/25 bg-[rgba(20,24,23,0.97)] p-1.5 shadow-[0_28px_56px_rgba(0,0,0,0.55)] backdrop-blur-xl"
        >
          {options.map((option, index) => {
            const isSelected = option.value === value;
            const isActive = index === activeIndex;
            return (
              <li
                key={option.value}
                id={`${listboxId}-option-${index}`}
                role="option"
                aria-selected={isSelected}
              >
                <button
                  ref={(element) => {
                    optionRefs.current[index] = element;
                  }}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pick(index)}
                  onMouseEnter={() => setActiveIndex(index)}
                  style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}
                  className={`dd-opt flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-[10px] px-3 py-2.5 text-left text-sm break-words transition-colors ${
                    isActive
                      ? 'bg-emerald-400/15 text-white'
                      : isSelected
                        ? 'text-emerald-200'
                        : 'text-zinc-200'
                  }`}
                >
                  {isSelected ? (
                    <svg
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-emerald-400"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  ) : (
                    <span className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span className="min-w-0 flex-1 break-words">
                    {option.label}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
