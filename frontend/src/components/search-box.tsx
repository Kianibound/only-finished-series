'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ImageWithFallback } from '@/components/image-with-fallback';
import {
  fetchSeries,
  TMDB_POSTER_BASE,
  type SeriesSummary,
} from '@/lib/series-api';
import { buildSeriesSlugFromSeries } from '@/lib/series-slug';
import { MutedText } from '@/components/ui';

interface SearchBoxProps {
  initialQuery?: string;
  onSearch: (query: string) => void;
  className?: string;
}

function MagnifierIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function FilmIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" />
    </svg>
  );
}

export function SearchBox({
  initialQuery = '',
  onSearch,
  className = '',
}: SearchBoxProps) {
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);
  const [suggestions, setSuggestions] = useState<SeriesSummary[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [userTyping, setUserTyping] = useState(false);
  const requestToken = useRef(0);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      if (wrapperRef.current?.contains(event.target as Node)) {
        return;
      }

      requestToken.current += 1;
      setValue('');
      setSuggestions([]);
      setOpen(false);
      setActiveIndex(-1);
    }

    document.addEventListener('pointerdown', handlePointerDown);

    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  useEffect(() => {
    // Suggestions must only appear in response to the user typing. A remount
    // with an initial query (e.g. after pressing Enter navigates to /?q=…)
    // must not fetch or open the dropdown on its own.
    if (!userTyping) {
      return;
    }

    const query = value.trim();

    if (query.length < 2) {
      return;
    }

    const token = requestToken.current + 1;
    requestToken.current = token;

    const timer = setTimeout(() => {
      fetchSeries({ q: query, limit: 8 })
        .then((result) => {
          if (requestToken.current !== token) {
            return;
          }

          setSuggestions(result.items);
          setActiveIndex(-1);
          setOpen(result.items.length > 0);
        })
        .catch(() => {
          if (requestToken.current === token) {
            setSuggestions([]);
            setOpen(false);
          }
        });
    }, 300);

    return () => clearTimeout(timer);
  }, [value, userTyping]);

  const showSuggestions =
    open && value.trim().length >= 2 && suggestions.length > 0;

  function submit(query = value) {
    setOpen(false);
    setActiveIndex(-1);
    onSearch(query.trim());
  }

  function clear() {
    setValue('');
    setSuggestions([]);
    setOpen(false);
    onSearch('');
  }

  function pickSuggestion(series: SeriesSummary) {
    setOpen(false);
    router.push(
      `/series/${buildSeriesSlugFromSeries(
        series.originalTitle,
        series.title,
        series.tmdbId,
      )}`,
    );
  }

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="flex items-center rounded-lg border border-zinc-700 bg-zinc-950 focus-within:border-emerald-500"
      >
        <input
          type="text"
          value={value}
          onChange={(event) => {
            const next = event.target.value;
            setValue(next);
            setUserTyping(true);

            if (next.trim().length < 2) {
              requestToken.current += 1;
              setSuggestions([]);
              setOpen(false);
              setActiveIndex(-1);
            }
          }}
          onFocus={() => {
            if (suggestions.length > 0) {
              setOpen(true);
            }
          }}
          onBlur={() => {
            requestToken.current += 1;
            setOpen(false);
            setActiveIndex(-1);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              requestToken.current += 1;
              setOpen(false);
              setActiveIndex(-1);
            } else if (event.key === 'ArrowDown' && open) {
              event.preventDefault();
              setActiveIndex((current) =>
                Math.min(current + 1, suggestions.length - 1),
              );
            } else if (event.key === 'ArrowUp' && open) {
              event.preventDefault();
              setActiveIndex((current) => Math.max(current - 1, -1));
            } else if (
              event.key === 'Enter' &&
              open &&
              activeIndex >= 0 &&
              suggestions[activeIndex]
            ) {
              event.preventDefault();
              pickSuggestion(suggestions[activeIndex]);
            }
          }}
          placeholder="Search series…"
          aria-label="Search series"
          className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-500"
        />

        {value ? (
          <button
            type="button"
            onClick={clear}
            aria-label="Clear search"
            className="flex cursor-pointer items-center self-stretch px-2 text-zinc-500 transition hover:text-zinc-200"
          >
            ×
          </button>
        ) : null}

        <button
          type="submit"
          aria-label="Search"
          className="cursor-pointer rounded-r-lg px-3 py-2 text-zinc-300 transition hover:text-white"
        >
          <MagnifierIcon />
        </button>
      </form>

      {showSuggestions ? (
        <ul className="absolute left-0 right-0 top-full z-30 mt-1 max-h-80 overflow-auto rounded-lg border border-zinc-700 bg-zinc-900 shadow-xl">
          {suggestions.map((series, index) => (
            <li key={series.tmdbId}>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pickSuggestion(series)}
                className={`flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left text-sm transition ${
                  index === activeIndex
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-200 hover:bg-zinc-800'
                }`}
              >
                <span className="relative h-[60px] w-10 shrink-0 overflow-hidden rounded bg-zinc-800">
                  {series.posterPath ? (
                    <ImageWithFallback
                      src={`${TMDB_POSTER_BASE}${series.posterPath}`}
                      alt=""
                      sizes="40px"
                      className="object-cover"
                      fallback={
                        <span className="flex h-full w-full items-center justify-center text-zinc-600">
                          <FilmIcon />
                        </span>
                      }
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-zinc-600">
                      <FilmIcon />
                    </span>
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate">{series.title}</span>
                <MutedText size="xs" as="span" className="shrink-0">
                  {series.firstAirYear ?? '—'}
                </MutedText>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
